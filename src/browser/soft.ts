import { browser, createRouter, type History, route } from '@brishstack/router/core';
import { code, page } from './code.js';
import { say } from './say.js';
import { tabs } from './tabs.js';

/** Lifecycle callbacks invoked around each soft-navigation DOM swap. */
export interface SoftNavHooks {
  /** Called right before `<main>` and page chrome are replaced. */
  dispose?: () => void;
  /** Called right after `<main>` and page chrome are replaced. */
  mount?: () => void;
}

type PressGlobal = typeof globalThis & { __pressNav?: SoftNavHooks[] };
const hookList = (): SoftNavHooks[] => ((globalThis as PressGlobal).__pressNav ??= []);

/** Registers island dispose/mount callbacks for soft navigation. Returns an unregister function. */
export function onSoftNav(hook: SoftNavHooks): () => void {
  const list = hookList();
  list.push(hook);
  return () => {
    const at = list.indexOf(hook);
    if (at >= 0) list.splice(at, 1);
  };
}

/** Whether opt-in soft navigation is enabled on the current document. */
export function isSoftNavEnabled(doc: Document = document): boolean {
  const root = doc.documentElement.getAttribute('data-soft-nav');
  if (root !== null) return root !== 'off' && root !== 'false';
  return doc.querySelector('script[data-soft-nav]') !== null;
}

/** Whether a click on `link` should be handled via soft navigation instead of a full page load. */
export function shouldIntercept(event: MouseEvent, link: HTMLAnchorElement, currentHref = location.href): boolean {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.hasAttribute('download') ||
    link.isContentEditable ||
    !/^(_self)?$/i.test(link.target) ||
    link.hasAttribute('hreflang') ||
    link.hasAttribute('data-no-soft-nav') ||
    /\bexternal\b/i.test(link.rel)
  )
    return false;
  const raw = link.getAttribute('href');
  if (!raw || raw.startsWith('#')) return false;
  let target: URL;
  let current: URL;
  try {
    current = new URL(currentHref);
    target = new URL(raw, current);
  } catch {
    return false;
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (target.origin !== current.origin) return false;
  if (target.pathname === current.pathname && target.search === current.search && target.hash) return false;
  return true;
}

/** Replaces, inserts, or removes an optional sibling/child element to match `nextEl`. */
function syncSlot(currentEl: Element | null, nextEl: Element | null, insert: (el: Element) => void): void {
  if (currentEl && nextEl) currentEl.replaceWith(nextEl);
  else if (nextEl) insert(nextEl);
  else currentEl?.remove();
}

/** Updates, creates, or removes a `<head>` element matched by `selector`. */
function syncHeadTag(
  doc: Document,
  selector: string,
  nextEl: Element | null,
  attr: string,
  create: () => Element,
): void {
  const current = doc.head.querySelector(selector);
  const value = nextEl?.getAttribute(attr);
  if (value == null) {
    current?.remove();
    return;
  }
  if (current) {
    current.setAttribute(attr, value);
  } else {
    const el = create();
    el.setAttribute(attr, value);
    doc.head.append(el);
  }
}

const HEAD_METAS: readonly { selector: string; attr: string; create: (doc: Document) => Element }[] = [
  {
    selector: 'meta[name="description"]',
    attr: 'content',
    create: (doc) => {
      const el = doc.createElement('meta');
      el.setAttribute('name', 'description');
      return el;
    },
  },
  {
    selector: 'link[rel="canonical"]',
    attr: 'href',
    create: (doc) => {
      const el = doc.createElement('link');
      el.setAttribute('rel', 'canonical');
      return el;
    },
  },
  {
    selector: 'meta[property="og:title"]',
    attr: 'content',
    create: (doc) => {
      const el = doc.createElement('meta');
      el.setAttribute('property', 'og:title');
      return el;
    },
  },
  {
    selector: 'meta[property="og:description"]',
    attr: 'content',
    create: (doc) => {
      const el = doc.createElement('meta');
      el.setAttribute('property', 'og:description');
      return el;
    },
  },
  {
    selector: 'meta[property="og:url"]',
    attr: 'content',
    create: (doc) => {
      const el = doc.createElement('meta');
      el.setAttribute('property', 'og:url');
      return el;
    },
  },
];

/** Normalizes a link's pathname for active-state comparisons. */
function normalizePath(href: string, base: string): string {
  try {
    return new URL(href, base).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return href;
  }
}

/** Updates `aria-current="page"` on `<header>` nav links without replacing `<header>`. */
function syncHeaderNav(currentDoc: Document, nextDoc: Document, url: URL): void {
  const currentLinks = currentDoc.querySelectorAll<HTMLAnchorElement>('header nav a[href]');
  if (!currentLinks.length) return;
  const active = new Set<string>();
  for (const link of nextDoc.querySelectorAll<HTMLAnchorElement>('header nav a[aria-current="page"]')) {
    const raw = link.getAttribute('href');
    if (raw) active.add(normalizePath(raw, url.href));
  }
  const targetPath = normalizePath(url.pathname, url.href);
  for (const link of currentLinks) {
    const raw = link.getAttribute('href');
    const path = raw ? normalizePath(raw, url.href) : '';
    const isCurrent = active.size > 0 ? active.has(path) : path === targetPath;
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

/** Module scripts that ran already, by address. A module runs once: after that, its hook draws again. */
const ran = new Set<string>();
const SCRIPTS = 'script[type="module"][src]';
const sheets = () => document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]');
const addresses = (doc: Document, url: URL, selector: string, attr: string) =>
  new Set([...doc.head.querySelectorAll(selector)].map((el) => new URL(el.getAttribute(attr)!, url).href));

/**
 * Loads the stylesheets that only the next page has. They rest until the function it gives is called: that one
 * changes from the styles of this page to those of the next.
 */
async function loadStyles(nextDoc: Document, url: URL): Promise<() => void> {
  const next = addresses(nextDoc, url, 'link[rel="stylesheet"][href]', 'href');
  const here = new Set([...sheets()].map(({ href }) => href));
  await Promise.all(
    [...next]
      .filter((href) => !here.has(href))
      .map(
        (href) =>
          new Promise((resolve) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.onerror = resolve;
            // Not by `media`: Safari then loads the file again, and the page stands without styles meanwhile.
            link.onload = () => {
              if (link.sheet) link.sheet.disabled = true;
              resolve(undefined);
            };
            link.href = href;
            document.head.append(link);
          }),
      ),
  );
  return () => {
    for (const { href, sheet } of sheets()) if (sheet) sheet.disabled = !next.has(href);
  };
}

/**
 * Swaps `<main>`, `<aside>`, mobile TOC, sidebar, header active nav state, and SEO `<head>` metadata
 * from `nextDoc` into `currentDoc`. Leaves `<header>` and `<footer class="foot">` (including canvases) intact.
 * Returns `false` if `nextDoc` or `currentDoc` lacks a `<main>` element.
 */
export function swapPage(nextDoc: Document, url: URL, currentDoc: Document = document): boolean {
  const currentMain = currentDoc.querySelector('main');
  const nextMain = nextDoc.querySelector('main');
  if (!currentMain || !nextMain) return false;

  const currentWrapper = currentMain.parentElement;
  const nextWrapper = nextMain.parentElement;

  const adoptedMain = currentDoc.importNode(nextMain, true);
  currentMain.replaceWith(adoptedMain);

  // Sync grid wrapper classes when moving between home and guide layouts.
  if (currentWrapper && nextWrapper && currentWrapper !== currentDoc.body && nextWrapper !== nextDoc.body) {
    currentWrapper.className = nextWrapper.className;
  }

  // Sync <aside> (OnThisPage) directly inside the same layout container as <main>.
  const currentAside = currentWrapper?.querySelector(':scope > aside') ?? null;
  const nextAside = nextWrapper?.querySelector(':scope > aside') ?? null;
  syncSlot(currentAside, nextAside ? currentDoc.importNode(nextAside, true) : null, (el) => adoptedMain.after(el));

  // Sync .press-bar slots (.side and .contents-menu) without touching <header> or <footer>.
  const currentBar = currentDoc.querySelector('.press-bar');
  const nextBar = nextDoc.querySelector('.press-bar');
  if (currentBar && nextBar) {
    const currentSide = currentBar.querySelector(':scope > .side');
    const nextSide = nextBar.querySelector(':scope > .side');
    syncSlot(currentSide, nextSide ? currentDoc.importNode(nextSide, true) : null, (el) => currentBar.prepend(el));
    const currentContents = currentBar.querySelector(':scope > .contents-menu');
    const nextContents = nextBar.querySelector(':scope > .contents-menu');
    syncSlot(currentContents, nextContents ? currentDoc.importNode(nextContents, true) : null, (el) =>
      currentBar.append(el),
    );
  }

  syncHeaderNav(currentDoc, nextDoc, url);

  // Update <head> metadata.
  if (nextDoc.title) currentDoc.title = nextDoc.title;
  for (const meta of HEAD_METAS) {
    syncHeadTag(currentDoc, meta.selector, nextDoc.head.querySelector(meta.selector), meta.attr, () =>
      meta.create(currentDoc),
    );
  }

  return true;
}

function scrollToTarget(url: URL, isFresh: boolean): void {
  if (url.hash) {
    const id = url.hash.slice(1);
    let target: HTMLElement | null = null;
    try {
      target = document.getElementById(decodeURIComponent(id));
    } catch {
      target = document.getElementById(id);
    }
    if (target) {
      target.scrollIntoView();
      return;
    }
  }
  if (isFresh) window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
}

function focusAndAnnounce(): void {
  const heading = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main');
  if (heading) {
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  if (document.title) say(document.title);
}

export interface SoftNavOptions {
  /** Enable even when `data-soft-nav` is absent (for tests). */
  force?: boolean;
  /** Custom history implementation (defaults to `browser()`). */
  history?: History;
  /** Custom fetch implementation (defaults to global `fetch`). */
  fetch?: typeof fetch;
  /** Called instead of `location.assign(url)` on fallback (for tests). */
  fallback?: (url: string) => void;
}

type Loaded = { nextDoc: Document; url: URL; restyle: () => void };

/**
 * Starts opt-in client-side soft navigation backed by `@brishstack/router/core`.
 * Does nothing and returns `undefined` when `softNav` is disabled.
 */
export function startSoftNav(options: SoftNavOptions = {}) {
  if (!options.force && !isSoftNavEnabled()) return undefined;

  const history = options.history ?? browser();
  const doFetch = options.fetch ?? fetch;
  const fallback = options.fallback ?? ((href: string) => location.assign(href));

  for (const src of addresses(document, new URL(location.href), SCRIPTS, 'src')) ran.add(src);
  let initialHref = history.get();
  let skipInitial = true;

  const router = createRouter({
    history,
    routes: [
      route('/*path', {
        load: async ({ location: loc, signal }) => {
          if (skipInitial && loc.href === initialHref) {
            skipInitial = false;
            return null;
          }
          skipInitial = false;
          const url = new URL(loc.href, location.origin);
          try {
            const response = await doFetch(url.href, { signal, headers: { Accept: 'text/html' } });
            if (signal.aborted) return null;
            const contentType = response.headers.get('content-type') ?? '';
            if (!response.ok || !contentType.includes('text/html')) {
              fallback(url.href);
              return null;
            }
            const html = await response.text();
            if (signal.aborted) return null;
            const nextDoc = new DOMParser().parseFromString(html, 'text/html');
            if (!nextDoc.querySelector('main')) {
              fallback(url.href);
              return null;
            }
            const restyle = await loadStyles(nextDoc, url);
            if (signal.aborted) return null;
            return { nextDoc, url, restyle };
          } catch (error) {
            if (signal.aborted || (error as { name?: string })?.name === 'AbortError') return null;
            fallback(url.href);
            return null;
          }
        },
      }),
    ],
  });

  const unsubscribe = router.subscribe((state) => {
    const data = state.matches[0]?.data as Loaded | null | undefined;
    if (state.status !== 'idle' || !data) return;
    initialHref = state.location.href;
    for (const hook of hookList()) hook.dispose?.();
    if (!swapPage(data.nextDoc, data.url)) {
      fallback(data.url.href);
      return;
    }
    data.restyle();
    const footer = document.querySelector<HTMLElement>('footer.foot');
    if (footer) footer.hidden = !data.nextDoc.querySelector('footer');
    code();
    page();
    tabs();
    for (const hook of hookList()) hook.mount?.();
    // A script that is new here draws its part by itself.
    for (const src of addresses(data.nextDoc, data.url, SCRIPTS, 'src'))
      if (!ran.has(src)) {
        ran.add(src);
        import(/* @vite-ignore */ src).catch(() => ran.delete(src));
      }
    scrollToTarget(data.url, state.fresh);
    if (!data.url.hash && state.fresh) focusAndAnnounce();
  });

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const link = target?.closest?.<HTMLAnchorElement>('a[href]');
    if (!link || !shouldIntercept(event, link)) return;
    const url = new URL(link.href, location.href);
    event.preventDefault();
    router.visit(url.pathname + url.search + url.hash);
  };

  // On the window, so that the scripts of the page go first: a live example may have links of its own.
  addEventListener('click', onClick);

  return {
    router,
    stop() {
      removeEventListener('click', onClick);
      unsubscribe();
      router.stop();
    },
  };
}

// Auto-start when loaded via the emitted `<script type="module" src=".../assets/soft.js" data-soft-nav>`.
if (typeof document !== 'undefined' && document.querySelector('script[data-soft-nav]')) startSoftNav();
