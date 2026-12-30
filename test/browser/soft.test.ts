// Opt-in client-side soft navigation backed by @brishstack/router/core.
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, firefox, webkit } from 'playwright';
import { build as viteBuild } from 'vite';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    browser: 'chromium' | 'firefox' | 'webkit';
  }
}

const browserName = inject('browser');
const softEntry = fileURLToPath(new URL('../../src/browser/soft.ts', import.meta.url));

function pageHtml(opts: {
  title: string;
  description: string;
  canonical?: string;
  heading: string;
  body: string;
  activeNav?: string;
  aside?: string;
  sideCurrent?: string;
  softNav?: boolean;
  includeMain?: boolean;
  head?: string;
  /** The page in the other language, and the language of this one. */
  other?: string;
  bangla?: boolean;
}): string {
  const canonical = opts.canonical ? `<link rel="canonical" href="${opts.canonical}">` : '';
  const nav = (href: string, label: string) =>
    `<a href="${href}"${opts.activeNav === href ? ' aria-current="page"' : ''}>${label}</a>`;
  const side = (href: string, label: string) =>
    `<a class="row" href="${href}"${opts.sideCurrent === href ? ' aria-current="page"' : ''}>${label}</a>`;
  const main =
    opts.includeMain === false
      ? '<div>no main element here</div>'
      : `<main id="page:text" tabindex="-1"><h1>${opts.heading}</h1>${opts.body}</main>`;
  const aside = opts.aside ? `<aside>${opts.aside}</aside>` : '';
  const softAttr = opts.softNav ? ' data-soft-nav' : '';
  const say = (en: string, bn: string) => (opts.bangla ? bn : en);
  const other = opts.other
    ? `<details class="menu"><summary>${say('EN', 'BN')}</summary><a id="switch" href="${opts.other}" hreflang="${say('bn', 'en')}" data-same>${say('Bangla', 'English')}</a></details>`
    : '';
  return `<!doctype html>
<html lang="${say('en', 'bn')}"${opts.bangla ? ' data-spaced' : ''}${softAttr}>
<head>
<meta charset="utf-8">
<title>${opts.title}</title>
<meta name="description" content="${opts.description}">
${canonical}
${opts.head ?? '<link rel="stylesheet" href="/plain.css">'}
<script type="module">import * as soft from '/soft.js'; window.__soft = soft;</script>
</head>
<body>
<header>
  <nav>${nav('/a/', 'Page A')}${nav('/b/', 'Page B')}${nav('/c/', 'Page C')}</nav>
  ${other}<button id="theme" aria-label="${say('Theme', 'রং')}">*</button>
</header>
<div class="layout">
  <div class="press-bar">
    <nav class="side">${side('/a/', 'Guide A')}${side('/b/', 'Guide B')}</nav>
    ${opts.aside ? '<nav class="contents-menu"><a href="#sec">Section</a></nav>' : ''}
  </div>
  ${main}
  ${aside}
</div>
<footer class="foot"><canvas id="rain" width="100" height="40"></canvas><span>${say('footer', 'শেষ')}</span></footer>
<dialog class="press-search"><input placeholder="${say('Search', 'খুঁজুন')}"></dialog>
<template data-copy data-copied="${say('Copied', 'কপি হয়েছে')}"><button>${say('Copy', 'কপি')}</button></template>
<p class="sr-only" role="status" data-said></p>
</body>
</html>`;
}

let server: Server;
let baseUrl: string;
let softBundle = '';
let browser: Browser;
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-soft-'));

beforeAll(async () => {
  const result = (await viteBuild({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
    build: {
      write: false,
      modulePreload: false,
      target: 'es2022',
      rolldownOptions: { input: softEntry, preserveEntrySignatures: 'strict' },
    },
  })) as { output: { type: string; code?: string }[] };
  softBundle = result.output.find(({ type }) => type === 'chunk')!.code!;

  const makeRoutes = (softNav: boolean): Record<string, { status?: number; type?: string; body: string }> => ({
    '/a/': {
      body: pageHtml({
        title: 'Page A · Docs',
        description: 'Description A',
        canonical: 'https://example.com/a/',
        heading: 'Heading A',
        body: [
          '<p>Body A</p>',
          '<a id="to-b" href="/b/">Go B</a>',
          '<a id="to-b-hash" href="/b/#sec">Go B sec</a>',
          '<a id="to-hash" href="#local">Local hash</a>',
          '<a id="to-ext" href="https://example.org/other">External</a>',
          '<a id="to-lang" href="/c/" hreflang="bn">Bangla</a>',
          '<a id="to-dl" href="/c/" download="file.html">Download</a>',
          '<a id="to-no-soft" href="/c/" data-no-soft-nav>No soft</a>',
          '<a id="to-app" href="/app/">App</a>',
          '<a id="to-missing" href="/missing/">Missing</a>',
          '<a id="to-no-main" href="/no-main/">No main</a>',
          '<a id="to-other" href="/other/">Not a page of these docs</a>',
          '<div id="local" style="margin-top:1200px">Local section</div>',
        ].join(''),
        activeNav: '/a/',
        aside: '<nav class="contents-list"><a href="#local">Local</a></nav>',
        sideCurrent: '/a/',
        softNav,
      }),
    },
    '/b/': {
      body: pageHtml({
        title: 'Page B · Docs',
        description: 'Description B',
        canonical: 'https://example.com/b/',
        heading: 'Heading B',
        body: '<p>Body B</p><div id="sec" style="margin-top:1400px">Target section B</div><a id="to-a" href="/a/">Go A</a>',
        activeNav: '/b/',
        aside: '<nav class="contents-list"><a href="#sec">Section B</a></nav>',
        sideCurrent: '/b/',
        softNav,
      }),
    },
    '/c/': {
      body: pageHtml({
        title: 'Page C · Docs',
        description: 'Description C',
        heading: 'Heading C',
        body: '<p>Body C</p>',
        activeNav: '/c/',
        softNav,
      }),
    },
    '/app/': {
      body: pageHtml({
        title: 'App · Docs',
        description: 'An app of its own',
        heading: 'App',
        body: '<div id="app"></div><a id="to-a" href="/a/">Go A</a>',
        head: '<link rel="stylesheet" href="/app.css"><script type="module" src="/app.js"></script>',
        softNav,
      }),
    },
    ...Object.fromEntries(
      [false, true].flatMap((bangla) =>
        ['one', 'two', 'front'].map((name) => [
          `${bangla ? '/bn' : ''}/${name}/`,
          {
            body: pageHtml({
              title: `${bangla ? 'বাংলা' : 'English'} ${name}`,
              description: name,
              heading: `${bangla ? 'বাংলা' : 'English'} ${name}`,
              body:
                name === 'front'
                  ? `<div data-soft-keep><p>${bangla ? 'হ্যালো' : 'Hello'}</p><i id="running"></i></div>`
                  : `<div style="height:3000px"></div><a id="to-two" href="${bangla ? '/bn' : ''}/two/">Two</a>`,
              head: `<link rel="stylesheet" href="/plain.css"><script type="module" src="/empty.js" data-search="/search-${bangla ? 'bn' : 'en'}.js"></script>`,
              other: `${bangla ? '' : '/bn'}/${name}/`,
              bangla,
              softNav,
            }),
          },
        ]),
      ),
    ),
    '/empty.js': { type: 'text/javascript', body: '' },
    '/plain.css': { type: 'text/css', body: 'main { color: rgb(1, 1, 1) } header { position: fixed; top: 0 }' },
    '/app.css': { type: 'text/css', body: 'main { background: rgb(2, 2, 2) }' },
    '/app.js': {
      type: 'text/javascript',
      body: `const draw = () => { const app = document.querySelector('#app'); if (app) app.textContent = 'runs'; };
(globalThis.__pressNav ??= []).push({ mount: draw });
draw();`,
    },
    '/no-main/': {
      body: pageHtml({
        title: 'No Main',
        description: 'No Main',
        heading: '',
        body: '',
        softNav,
        includeMain: false,
      }),
    },
    // Not made by press: an app beside the docs, with a <main> of its own.
    '/other/': { body: '<!doctype html><title>Other</title><main><h1>Other</h1></main>' },
    '/missing/': { status: 404, body: '<h1>Not found</h1>' },
  });

  server = createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/soft.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      res.end(softBundle);
      return;
    }
    if (reqUrl.pathname === '/disabled/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(makeRoutes(false)['/a/']!.body);
      return;
    }
    const route = makeRoutes(true)[reqUrl.pathname];
    if (!route) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<h1>Not found</h1>');
      return;
    }
    res.writeHead(route.status ?? 200, { 'content-type': route.type ?? 'text/html; charset=utf-8' });
    res.end(route.body);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${address.port}`;
  browser = await { chromium, firefox, webkit }[browserName].launch();
});

afterAll(async () => {
  await browser?.close();
  server?.close();
  rmSync(temp, { recursive: true, force: true });
});

afterEach(async () => {
  for (const context of browser.contexts()) await context.close();
});

describe('soft navigation', () => {
  it('swaps main, aside, sidebar, header nav, and head metadata while preserving footer canvas identity', async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/a/`);

    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      const mod = (
        window as unknown as {
          __soft: {
            onSoftNav: (hook: { dispose?: () => void; mount?: () => void }) => () => void;
            startSoftNav: () => unknown;
          };
        }
      ).__soft;
      const w = window as unknown as {
        __events: string[];
        __canvas: Element | null;
        __footer: Element | null;
        __header: Element | null;
        __navCount: number;
      };
      w.__events = [];
      w.__canvas = document.querySelector('footer.foot canvas');
      w.__footer = document.querySelector('footer.foot');
      w.__header = document.querySelector('header');
      w.__navCount = 1;
      mod.onSoftNav({
        dispose: () => w.__events.push('dispose'),
        mount: () => w.__events.push('mount'),
      });
      mod.startSoftNav();
    });

    await page.click('#to-b');
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Heading B');

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __events: string[];
        __canvas: Element | null;
        __footer: Element | null;
        __header: Element | null;
        __navCount: number;
      };
      return {
        pathname: location.pathname,
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        headerActive: document.querySelector('header nav a[aria-current="page"]')?.getAttribute('href'),
        sideActive: document.querySelector('.side a[aria-current="page"]')?.getAttribute('href'),
        asideText: document.querySelector('aside .contents-list a')?.textContent,
        sameCanvas: document.querySelector('footer.foot canvas') === w.__canvas,
        sameFooter: document.querySelector('footer.foot') === w.__footer,
        sameHeader: document.querySelector('header') === w.__header,
        didNotReload: w.__navCount === 1,
        events: w.__events,
      };
    });

    expect(result).toEqual({
      pathname: '/b/',
      title: 'Page B · Docs',
      description: 'Description B',
      canonical: 'https://example.com/b/',
      headerActive: '/b/',
      sideActive: '/b/',
      asideText: 'Section B',
      sameCanvas: true,
      sameFooter: true,
      sameHeader: true,
      didNotReload: true,
      events: ['dispose', 'mount'],
    });
  });

  it('removes canonical and aside when target page omits them, and handles back navigation', async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/a/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      const mod = (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft;
      (window as unknown as { __canvas: Element | null }).__canvas = document.querySelector('footer.foot canvas');
      mod.startSoftNav();
    });

    await page.evaluate(() => {
      const a = document.createElement('a');
      a.id = 'go-c';
      a.href = '/c/';
      a.textContent = 'C';
      document.querySelector('main')!.append(a);
    });
    await page.click('#go-c');
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Heading C');

    const atC = await page.evaluate(() => ({
      canonical: document.querySelector('link[rel="canonical"]'),
      aside: document.querySelector('aside'),
      sameCanvas:
        document.querySelector('footer.foot canvas') === (window as unknown as { __canvas: Element | null }).__canvas,
    }));
    expect(atC).toEqual({ canonical: null, aside: null, sameCanvas: true });

    await page.goBack();
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Heading A');
    const backAtA = await page.evaluate(() => ({
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      hasAside: !!document.querySelector('aside'),
      sameCanvas:
        document.querySelector('footer.foot canvas') === (window as unknown as { __canvas: Element | null }).__canvas,
    }));
    expect(backAtA).toEqual({
      canonical: 'https://example.com/a/',
      hasAside: true,
      sameCanvas: true,
    });
  });

  it('brings along the script and the styles of a page that is an app of its own', async () => {
    const page = await browser.newPage();
    // The new styles are slow. Until they are there, the old page keeps its own.
    await page.route('**/app.css', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });
    await page.goto(`${baseUrl}/a/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    const looks = () =>
      page.evaluate(() => {
        const { color, backgroundColor } = getComputedStyle(document.querySelector('main')!);
        return { heading: document.querySelector('main h1')!.textContent, color, backgroundColor };
      });
    const plain = { heading: 'Heading A', color: 'rgb(1, 1, 1)', backgroundColor: 'rgba(0, 0, 0, 0)' };
    const app = { heading: 'App', color: 'rgb(0, 0, 0)', backgroundColor: 'rgb(2, 2, 2)' };
    await page.evaluate(() => (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft.startSoftNav());

    await page.click('#to-app');
    await page.waitForTimeout(150);
    expect(await looks()).toEqual(plain);
    await page.waitForFunction(() => document.querySelector('#app')?.textContent === 'runs');
    expect(await looks()).toEqual(app);

    await page.goBack();
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Heading A');
    expect(await looks()).toEqual(plain);

    await page.goForward();
    await page.waitForFunction(() => document.querySelector('#app')?.textContent === 'runs');
    expect(await looks()).toEqual(app);
  });

  it('leaves a link to the script on the page that takes it, such as a live example', async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/a/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft.startSoftNav();
      // Later than ours, and on the document: components have their listeners there.
      document.addEventListener('click', (event) => event.preventDefault());
    });
    await page.click('#to-b');
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname).toBe('/a/');
  });

  it('changes the language without a reload: the words change, and what runs in the frame of the page stays', async () => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
    await page.goto(`${baseUrl}/one/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft.startSoftNav();
      const theme = document.querySelector<HTMLElement>('#theme')!;
      theme.addEventListener('click', () => (theme.dataset.clicked = 'yes'));
      (window as unknown as { __canvas: Element | null }).__canvas = document.querySelector('footer canvas');
      scrollTo(0, 900);
    });
    const change = async (heading: string) => {
      await page.click('header summary');
      await page.click('#switch');
      await page.waitForFunction((text) => document.querySelector('main h1')?.textContent === text, heading);
    };
    const looks = () =>
      page.evaluate(() => {
        const { lang, dataset } = document.documentElement;
        return {
          path: location.pathname,
          lang,
          spaced: dataset.spaced,
          menu: document.querySelector('header summary')!.textContent,
          isOpen: document.querySelector<HTMLDetailsElement>('header details')!.open,
          focus: document.activeElement!.nodeName,
          other: document.querySelector<HTMLAnchorElement>('#switch')!.pathname,
          theme: document.querySelector('#theme')!.ariaLabel,
          footer: document.querySelector('footer span')!.textContent,
          search: document.querySelector<HTMLInputElement>('.press-search input')!.placeholder,
          file: document.querySelector<HTMLElement>('[data-search]')!.dataset.search,
          copied: document.querySelector<HTMLElement>('template')!.dataset.copied,
          scrolled: Math.round(scrollY),
          sameCanvas:
            document.querySelector('footer canvas') === (window as unknown as { __canvas: Element | null }).__canvas,
        };
      });
    await change('বাংলা one');
    const bangla = {
      path: '/bn/one/',
      lang: 'bn',
      spaced: '',
      menu: 'BN',
      isOpen: false,
      focus: 'SUMMARY',
      other: '/one/',
      theme: 'রং',
      footer: 'শেষ',
      search: 'খুঁজুন',
      file: '/search-bn.js',
      copied: 'কপি হয়েছে',
      scrolled: 900,
      sameCanvas: true,
    };
    expect(await looks()).toEqual(bangla);
    await page.click('#theme');
    expect(await page.locator('#theme').getAttribute('data-clicked')).toBe('yes');

    await change('English one');
    expect(await looks()).toEqual({
      ...bangla,
      path: '/one/',
      lang: 'en',
      spaced: undefined,
      menu: 'EN',
      other: '/bn/one/',
      theme: 'Theme',
      footer: 'footer',
      search: 'Search',
      file: '/search-en.js',
      copied: 'Copied',
    });

    // Another page in the same language: the menu leads to that page in the other one.
    await page.click('#to-two');
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'English two');
    expect(await page.locator('#switch').evaluate((link) => (link as HTMLAnchorElement).pathname)).toBe('/bn/two/');
  });

  it('keeps a page that runs, marked with data-soft-keep, when only the language changes', async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/front/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      const w = window as unknown as {
        __soft: { startSoftNav: () => unknown; onSoftNav: (hook: { dispose: () => void }) => void };
        __events: string[];
      };
      w.__events = [];
      w.__soft.onSoftNav({ dispose: () => w.__events.push('dispose') });
      w.__soft.startSoftNav();
      document.querySelector('#running')!.append('still here');
    });
    await page.click('header summary');
    await page.click('#switch');
    await page.waitForFunction(() => document.querySelector('main p')?.textContent === 'হ্যালো');
    expect(await page.locator('#running').textContent()).toBe('still here');
    expect(await page.evaluate(() => (window as unknown as { __events: string[] }).__events)).toEqual([]);
  });

  it('scrolls to #hash target after soft navigation', async () => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
    await page.goto(`${baseUrl}/a/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    await page.evaluate(() => {
      const mod = (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft;
      mod.startSoftNav();
    });

    await page.click('#to-b-hash');
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Heading B');
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(200);
  });

  it('opens a page that press did not make as a page of its own, and Back returns to the docs', async () => {
    const page = await browser.newPage();
    const start = async () => {
      await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
      await page.evaluate(() =>
        (window as unknown as { __soft: { startSoftNav: () => unknown } }).__soft.startSoftNav(),
      );
    };
    await page.goto(`${baseUrl}/b/`);
    await start();
    await page.click('#to-a');
    await page.waitForFunction(() => document.title.startsWith('Page A'));
    await page.click('#to-other');
    await page.waitForFunction(() => document.title === 'Other');
    expect(await page.locator('header').count()).toBe(0);
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Heading A');
    expect(new URL(page.url()).pathname).toBe('/a/');
    expect(await page.locator('header').count()).toBe(1);
  });

  it('falls back gracefully for missing target, missing main, disabled mode, and non-intercepted links', async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/a/`);

    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    const checks = await page.evaluate(() => {
      const mod = (
        window as unknown as {
          __soft: {
            isSoftNavEnabled: () => boolean;
            shouldIntercept: (event: MouseEvent, link: HTMLAnchorElement, href?: string) => boolean;
            startSoftNav: () => unknown;
          };
        }
      ).__soft;
      const click = (init: MouseEventInit = {}) => new MouseEvent('click', { button: 0, ...init });
      const el = (id: string) => document.querySelector<HTMLAnchorElement>(id)!;
      return {
        enabled: mod.isSoftNavEnabled(),
        normal: mod.shouldIntercept(click(), el('#to-b')),
        meta: mod.shouldIntercept(click({ metaKey: true }), el('#to-b')),
        ctrl: mod.shouldIntercept(click({ ctrlKey: true }), el('#to-b')),
        shift: mod.shouldIntercept(click({ shiftKey: true }), el('#to-b')),
        middle: mod.shouldIntercept(click({ button: 1 }), el('#to-b')),
        hash: mod.shouldIntercept(click(), el('#to-hash')),
        external: mod.shouldIntercept(click(), el('#to-ext')),
        hreflang: mod.shouldIntercept(click(), el('#to-lang')),
        download: mod.shouldIntercept(click(), el('#to-dl')),
        noSoft: mod.shouldIntercept(click(), el('#to-no-soft')),
      };
    });

    expect(checks).toEqual({
      enabled: true,
      normal: true,
      meta: false,
      ctrl: false,
      shift: false,
      middle: false,
      hash: false,
      external: false,
      hreflang: true,
      download: false,
      noSoft: false,
    });

    // Fallback when target returns 404 or lacks <main>.
    const fallbacks = await page.evaluate(async () => {
      const mod = (
        window as unknown as {
          __soft: {
            startSoftNav: (opts: { fallback: (url: string) => void }) => { stop: () => void } | undefined;
          };
        }
      ).__soft;
      const seen: string[] = [];
      const handle = mod.startSoftNav({ fallback: (url) => seen.push(url) });
      document.querySelector<HTMLAnchorElement>('#to-missing')!.click();
      await new Promise((r) => setTimeout(r, 100));
      document.querySelector<HTMLAnchorElement>('#to-no-main')!.click();
      await new Promise((r) => setTimeout(r, 100));
      document.querySelector<HTMLAnchorElement>('#to-other')!.click();
      await new Promise((r) => setTimeout(r, 100));
      handle?.stop();
      return seen;
    });
    expect(fallbacks).toEqual([`${baseUrl}/missing/`, `${baseUrl}/no-main/`, `${baseUrl}/other/`]);

    // Disabled by default when data-soft-nav is absent.
    await page.goto(`${baseUrl}/disabled/`);
    await page.waitForFunction(() => Boolean((window as unknown as { __soft?: unknown }).__soft));
    const disabledResult = await page.evaluate(() => {
      const mod = (
        window as unknown as {
          __soft: {
            isSoftNavEnabled: () => boolean;
            startSoftNav: () => unknown;
          };
        }
      ).__soft;
      return { enabled: mod.isSoftNavEnabled(), started: mod.startSoftNav() };
    });
    expect(disabledResult).toEqual({ enabled: false, started: undefined });
  });
});
