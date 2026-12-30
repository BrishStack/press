import { browser, createRouter, type History, route } from '@brishstack/router/core';
import { code, page } from './code.js';
import { follow, show } from './menus.js';
import { say } from './say.js';
import { showSingle } from './single.js';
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
    link.hasAttribute('data-no-soft-nav') ||
    /\bexternal\b/i.test(link.rel)
  )
    return false;
  const raw = link.getAttribute('href');
  if (!raw || raw.startsWith('#')) return false;
  // For an address that cannot be read, these are empty.
  const { protocol, origin, pathname, search, hash } = link;
  const current = new URL(currentHref);
  if (!/^https?:$/.test(protocol) || origin !== current.origin) return false;
  if (pathname === current.pathname && search === current.search && hash) return false;
  return true;
}

/** Replaces, inserts, or removes an optional sibling/child element to match `nextEl`. */
function syncSlot(currentEl: Element | null, nextEl: Element | null, insert: (el: Element) => void): void {
  if (currentEl && nextEl) currentEl.replaceWith(nextEl);
  else if (nextEl) insert(nextEl);
  else currentEl?.remove();
}

/** What in `<head>` tells others about the page. */
const ABOUT = [
  'meta[name="description"]',
  'link[rel="canonical"]',
  'meta[property="og:title"]',
  'meta[property="og:description"]',
  'meta[property="og:url"]',
];

/** What in an element is in a language, or leads to a page in one. */
const WORDS =
  'href hreflang lang title placeholder aria-label aria-current data-same data-results data-best data-part data-none';
/** Those that only some pages have. Others that are missing may be set by a script of the page. */
const SOMETIMES = ['aria-current', 'data-same'];

/**
 * Gives `here` the words and the links of `next`, which is the same part of another page. Its elements stay, with their
 * listeners and with what scripts put between them.
 */
function reword(here: Element, next: Element): void {
  for (const name of WORDS.split(' ')) {
    const value = next.getAttribute(name);
    if (value === null) {
      if (SOMETIMES.includes(name)) here.removeAttribute(name);
    } else if (value !== here.getAttribute(name)) here.setAttribute(name, value);
  }
  let at = here.firstChild;
  for (const child of next.childNodes) {
    let node = at;
    while (node && node.nodeName !== child.nodeName) node = node.nextSibling;
    if (!node) continue;
    at = node.nextSibling;
    if (child instanceof Text) {
      if (node.nodeValue !== child.nodeValue) node.nodeValue = child.nodeValue;
    } else if (child instanceof Element && child.localName !== 'svg') reword(node as Element, child);
  }
}

/** The parts of a page around its text, and the language of it all. */
function syncFrame(currentDoc: Document, nextDoc: Document): void {
  for (const selector of ['.press-skip', 'header', 'footer']) {
    const here = currentDoc.querySelector(`body > ${selector}`);
    const next = nextDoc.querySelector(`body > ${selector}`);
    if (here && next) reword(here, next);
  }
  const root = currentDoc.documentElement;
  const nextRoot = nextDoc.documentElement;
  if (root.lang === nextRoot.lang) return;
  // New ones, because the box may have loaded the guides of the other language.
  for (const selector of ['.press-search', 'template[data-copy]']) {
    const next = nextDoc.querySelector(selector);
    if (next) currentDoc.querySelector(selector)?.replaceWith(currentDoc.importNode(next, true));
  }
  const file = nextDoc.querySelector<HTMLElement>('[data-search]')?.dataset.search;
  const script = currentDoc.querySelector<HTMLElement>('[data-search]');
  if (file && script) script.dataset.search = file;
  // Last: scripts of the page may wait for it.
  root.dir = nextRoot.dir;
  root.toggleAttribute('data-spaced', nextRoot.hasAttribute('data-spaced'));
  root.lang = nextRoot.lang;
}

/** Whether both pages are the same one that runs, such as a front with a scene, in two languages. */
const isKept = (nextDoc: Document, currentDoc: Document = document): boolean =>
  currentDoc.documentElement.lang !== nextDoc.documentElement.lang &&
  [currentDoc, nextDoc].every((doc) => doc.querySelector('main [data-soft-keep]'));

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
 * Swaps `<main>`, `<aside>`, mobile TOC, sidebar, and SEO `<head>` metadata from `nextDoc` into `currentDoc`.
 * `<header>` and `<footer class="foot">` get the words and links of the next page, and keep their elements
 * (including canvases).
 * Returns `false` if `nextDoc` or `currentDoc` lacks a `<main>` element.
 */
export function swapPage(nextDoc: Document, currentDoc: Document = document): boolean {
  const currentMain = currentDoc.querySelector('main');
  const nextMain = nextDoc.querySelector('main');
  if (!currentMain || !nextMain) return false;

  const currentWrapper = currentMain.parentElement;
  const nextWrapper = nextMain.parentElement;

  let adoptedMain = currentMain;
  if (isKept(nextDoc, currentDoc)) reword(currentMain, nextMain);
  else {
    adoptedMain = currentDoc.importNode(nextMain, true);
    currentMain.replaceWith(adoptedMain);
  }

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

  syncFrame(currentDoc, nextDoc);

  // Update <head> metadata.
  if (nextDoc.title) currentDoc.title = nextDoc.title;
  for (const selector of ABOUT) {
    const next = nextDoc.head.querySelector(selector);
    syncSlot(currentDoc.head.querySelector(selector), next && currentDoc.importNode(next, true), (el) =>
      currentDoc.head.append(el),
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

  /** The browser opens the page. Without an end, so that the router does not add the address to the history as well. */
  const leave = (href: string) => {
    fallback(href);
    return new Promise<null>(() => {});
  };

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
            const html = response.ok && contentType.includes('text/html') ? await response.text() : '';
            if (signal.aborted) return null;
            const nextDoc = new DOMParser().parseFromString(html, 'text/html');
            // A page that press did not make, such as an app beside the docs, has its own frame, styles and scripts.
            if (!nextDoc.querySelector('main') || !isSoftNavEnabled(nextDoc)) return leave(url.href);
            const restyle = await loadStyles(nextDoc, url);
            if (signal.aborted) return null;
            return { nextDoc, url, restyle };
          } catch (error) {
            if (signal.aborted || (error as { name?: string })?.name === 'AbortError') return null;
            return leave(url.href);
          }
        },
      }),
    ],
  });

  /** The link to another language that was chosen. */
  let switched: HTMLAnchorElement | undefined;

  const unsubscribe = router.subscribe((state) => {
    const data = state.matches[0]?.data as Loaded | null | undefined;
    if (state.status !== 'idle' || !data) return;
    initialHref = state.location.href;
    const { nextDoc, url } = data;
    const kept = isKept(nextDoc);
    if (!kept) for (const hook of hookList()) hook.dispose?.();
    const place = document.querySelector('.side .menu')?.scrollTop;
    if (!swapPage(nextDoc)) {
      fallback(url.href);
      return;
    }
    data.restyle();
    const footer = document.querySelector<HTMLElement>('footer.foot');
    if (footer) footer.hidden = !nextDoc.querySelector('footer');
    code();
    page();
    tabs();
    showSingle();
    if (!kept) for (const hook of hookList()) hook.mount?.();
    // A script that is new here draws its part by itself.
    for (const src of addresses(nextDoc, url, SCRIPTS, 'src'))
      if (!ran.has(src)) {
        ran.add(src);
        import(/* @vite-ignore */ src).catch(() => ran.delete(src));
      }
    follow();
    show(place);
    for (const menu of document.querySelectorAll<HTMLDetailsElement>('header details[open]')) {
      // Safari does not focus a link that is pressed.
      if (switched || menu.contains(document.activeElement))
        menu.querySelector('summary')!.focus({ preventScroll: true });
      menu.open = false;
    }
    const from = switched;
    switched = undefined;
    // In another language, the reader stays at the place, and the keyboard at the menu.
    if (from && state.fresh) {
      if (!('same' in from.dataset)) scrollToTarget(url, true);
      say(document.title);
      return;
    }
    scrollToTarget(url, state.fresh);
    if (!url.hash && state.fresh) focusAndAnnounce();
  });

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const link = target?.closest?.<HTMLAnchorElement>('a[href]');
    if (!link || !shouldIntercept(event, link)) return;
    const url = new URL(link.href, location.href);
    event.preventDefault();
    switched = link.hreflang ? link : undefined;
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
