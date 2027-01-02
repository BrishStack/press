// The sample site in a real browser, as a server with a strict Content Security Policy would send it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import axe from 'axe-core';
import { type Browser, type BrowserContextOptions, chromium, firefox, type Page, webkit } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { build } from '../../src/build/index.js';
import { folder, settings } from '../folder.js';
import { isDropped, isError, serve } from '../serve.js';

declare module 'vitest' {
  interface ProvidedContext {
    browser: 'chromium' | 'firefox' | 'webkit';
  }
}

const name = inject('browser');
/** Safari leaves links out of the Tab key unless Option is held too. */
const TAB = name === 'webkit' ? 'Alt+Tab' : 'Tab';
const GUIDE = 'start/everything/';
const PAGES = [
  '',
  'start/',
  GUIDE,
  'start/water/',
  'start/live/',
  'bn/',
  'bn/start/water/',
  'bn/start/live/',
  'bn/start/everything/',
  'ar/',
  'ar/start/water/',
  'tea/leaf/',
  'nope',
];

const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-'));
let browser: Browser;
let site: Awaited<ReturnType<typeof serve>>;
let errors: string[] = [];
beforeAll(async () => {
  const out = join(temp, 'out');
  const { policy } = await build(fileURLToPath(new URL('../site', import.meta.url)), out);
  site = await serve(out, '/tea-shop/', { policy });
  browser = await { chromium, firefox, webkit }[name].launch();
});
afterAll(async () => {
  await browser?.close();
  site?.close();
  rmSync(temp, { recursive: true, force: true });
});
afterEach(async () => {
  for (const context of browser.contexts()) await context.close();
  const told = errors;
  errors = [];
  // The one page that is not there says so.
  expect(told.filter((text) => !text.includes('404'))).toEqual([]);
});

async function open(path: string, options: BrowserContextOptions = {}, prepare?: (page: Page) => Promise<unknown>) {
  const context = await browser.newContext({
    viewport: { width: 1408, height: 900 },
    colorScheme: 'light',
    ...options,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => isDropped(String(error)) || errors.push(String(error)));
  page.on('console', (message) => isError(message) && errors.push(message.text()));
  await prepare?.(page);
  await page.goto(new URL(path, site.url).href);
  return page;
}
const phone = { viewport: { width: 390, height: 844 } };

async function accessible(page: Page, where: string) {
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async () => {
    // Colours that change slowly are hard to read half way.
    const changes = document.getAnimations().filter((each) => each instanceof CSSTransition);
    await Promise.allSettled(changes.map(({ finished }) => finished));
    const run = (globalThis as unknown as { axe: typeof axe }).axe.run;
    return (await run(document)).violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(' ')}`);
  });
  expect(violations, where).toEqual([]);
}
/** What has the focus: its text, and whether a line around it shows that. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const box = el.getBoundingClientRect();
    const { outlineStyle, outlineWidth } = getComputedStyle(el);
    const inView = box.width > 1 && box.height > 1 && box.bottom > 0 && box.top < innerHeight && box.right > 0;
    return {
      text: el.textContent!.trim(),
      label: el.getAttribute('aria-label'),
      tag: el.localName,
      id: el.id,
      visible: inView && outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2,
    };
  });
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const isDark = async (page: Page) => {
  const [value = '1'] = (await background(page)).match(/[\d.]+/g)!;
  return (await background(page)).startsWith('oklch') ? Number(value) < 0.5 : Number(value) < 100;
};
/** How far the page can be moved sideways. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

describe('accessibility', () => {
  describe.each(['light', 'dark'] as const)('in %s', (colorScheme) => {
    it.each(PAGES)('axe finds nothing on "/%s"', async (path) => {
      await accessible(await open(path, { colorScheme }), path);
    });
  });

  it('axe finds nothing on a phone, with the menus open', async () => {
    for (const path of ['', GUIDE, 'bn/start/water/', 'ar/']) {
      const page = await open(path, phone);
      await page.locator('.side summary').click();
      await accessible(page, path);
      await page.locator('header summary').click();
      await accessible(page, path);
    }
  });

  it('axe finds nothing on a page that moved, before it leads on', async () => {
    const html = await (await fetch(`${site.url}cups/`)).text();
    const body = html.replace(/<meta http-equiv="refresh"[^>]*>/, '');
    const page = await open('cups/', {}, (it) =>
      it.route('**/tea-shop/cups/', (route) => route.fulfill({ contentType: 'text/html', body })),
    );
    await accessible(page, 'cups/');
  });
});

describe('the keyboard', () => {
  it('goes from the top to the text at once', async () => {
    const page = await open(GUIDE);
    await page.keyboard.press(TAB);
    expect(await focused(page)).toMatchObject({ text: 'Skip to the text', visible: true });
    await page.keyboard.press('Enter');
    expect((await focused(page)).id).toBe('page:text');
    await page.keyboard.press(TAB);
    expect(await focused(page)).toMatchObject({ text: 'three steps', visible: true });
  });

  it.each([
    ['a wide screen', {}],
    ['a phone', phone],
  ])('reaches everything on %s, and shows where it is', async (_, options) => {
    for (const path of ['', GUIDE, 'start/water/', 'ar/']) {
      const page = await open(path, options);
      // Not by a press: the Tab key would go on from there.
      if ('viewport' in options)
        await page.evaluate(() => document.querySelector('.side details')!.toggleAttribute('open', true));
      const all = await page.evaluate(async () => {
        // Boxes that do not scroll are no stops, which is known once they are drawn.
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        return [...document.querySelectorAll<HTMLElement>('a[href], button, summary, [tabindex="0"]')].filter(
          (el) => el.tabIndex >= 0 && el.checkVisibility() && !el.closest('details:not([open]) > :not(summary)'),
        ).length;
      });
      const seen: string[] = [];
      for (let step = 0; step < 100; step++) {
        await page.keyboard.press(TAB);
        const now = await focused(page);
        if (now.tag === 'body' || (now.text === 'Skip to the text' && step)) break;
        // In the list of a first page the whole line shows it.
        expect(now.visible, `${path}: ${now.tag} ${now.text}`).toBe(true);
        seen.push(now.text);
      }
      expect(seen.length, path).toBeGreaterThanOrEqual(all);
    }
  });

  it('opens the menu of a phone, closes it, and follows a link', async () => {
    const page = await open(GUIDE, phone);
    const summary = page.locator('.side summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await page.locator('.side a', { hasText: 'Guide' }).waitFor({ state: 'visible' });
    for (let step = 0; step < 3; step++) await page.keyboard.press(TAB);
    expect((await focused(page)).text).toBe('Hot water');
    await page.keyboard.press('Escape');
    expect(await summary.evaluate((el) => el === document.activeElement && !el.closest('details')!.open)).toBe(true);
    await page.keyboard.press('Enter');
    for (let step = 0; step < 3; step++) await page.keyboard.press(TAB);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/start/water/');
  });

  it('closes the languages, as a press elsewhere does', async () => {
    const page = await open(GUIDE);
    const menu = page.locator('header details');
    await menu.locator('summary').press('Enter');
    await page.keyboard.press(TAB);
    expect((await focused(page)).text).toBe('English');
    await page.keyboard.press('Escape');
    expect((await focused(page)).text).toContain('Language: English');
    await menu.locator('summary').click();
    expect(await menu.getAttribute('open')).toBe('');
    await page.locator('h1').click();
    expect(await menu.getAttribute('open')).toBeNull();
  });

  it('scrolls wide code, and does not stop where nothing scrolls', async () => {
    const page = await open(GUIDE);
    const boxes = page.locator('.guide pre, .guide .table-box');
    await expect
      .poll(() => boxes.evaluateAll((all) => all.map((el) => el.getAttribute('tabindex'))))
      .toEqual([null, '0', null]);
    const code = page.locator('.guide pre');
    expect(await code.getAttribute('aria-label')).toBe('ts');
    await code.focus();
    expect(await focused(page)).toMatchObject({ tag: 'pre', visible: true });
    for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowRight');
    // The WebKit of Playwright scrolls no box with the arrow keys, not even on an empty page.
    if (name !== 'webkit') await expect.poll(() => code.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    // Both tables are too wide for a phone, and are stops there.
    await page.setViewportSize({ width: 320, height: 700 });
    await expect.poll(() => boxes.last().getAttribute('role')).toBe('group');
  });
});

describe('a side list longer than the window', () => {
  const low = { viewport: { width: 1408, height: 220 } };
  const list = (page: Page) => page.locator('.side details');
  const stop = (page: Page) => list(page).getAttribute('tabindex');

  it('is a stop for the Tab key, with a name, and scrolls by keys', async () => {
    for (const path of [GUIDE, 'ar/start/water/']) {
      const page = await open(path, low);
      await expect.poll(() => stop(page), { message: path }).toBe('0');
      await accessible(page, path);
      expect(await list(page).getAttribute('aria-label')).toBe(
        await page.locator('nav.side').getAttribute('aria-label'),
      );
      let isReached = false;
      for (let step = 0; step < 20 && !isReached; step++) {
        await page.keyboard.press(TAB);
        isReached = await list(page).evaluate((el) => el === document.activeElement);
      }
      expect(isReached, path).toBe(true);
      expect((await focused(page)).visible).toBe(true);
      const top = () => list(page).evaluate((el) => el.scrollTop);
      await list(page).evaluate((el) => el.scrollTo(0, 0));
      for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowDown');
      // The WebKit of Playwright scrolls no box with the arrow keys, not even on an empty page.
      if (name !== 'webkit') await expect.poll(top).toBeGreaterThan(0);
      await list(page).evaluate((el) => el.scrollTo(0, 0));
      // The links in it are reached too, and come into view.
      await list(page).locator('a.row').last().focus();
      await expect.poll(top).toBeGreaterThan(0);
    }
  });

  it('leaves the keys of the search as they are', async () => {
    const page = await open(GUIDE, low);
    await expect.poll(() => stop(page)).toBe('0');
    const box = page.locator('.press-search');
    for (const place of [list(page), list(page).locator('a.row').last()])
      for (const key of ['/', 'Control+k']) {
        await place.focus();
        await page.keyboard.press(key);
        await expect.poll(() => box.evaluate((el: HTMLDialogElement) => el.open), { message: key }).toBe(true);
        await page.keyboard.press('Escape');
        await expect.poll(() => box.evaluate((el: HTMLDialogElement) => el.open)).toBe(false);
      }
  });

  it('is no stop once it fits, and none on a phone', async () => {
    const page = await open(GUIDE, low);
    await expect.poll(() => stop(page)).toBe('0');
    await page.setViewportSize({ width: 1408, height: 900 });
    await expect.poll(() => stop(page)).toBeNull();
    expect(await list(page).getAttribute('aria-label')).toBeNull();
    await page.setViewportSize({ width: 390, height: 220 });
    await page.locator('.side summary').click();
    // Long enough for the page to be looked at again.
    await page.waitForTimeout(200);
    expect(await stop(page)).toBeNull();
    await page.setViewportSize({ width: 1408, height: 220 });
    await expect.poll(() => stop(page)).toBe('0');
  });
});

describe('tabs', () => {
  const state = (page: Page) =>
    page.evaluate(() => ({
      chosen: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
      focus: document.activeElement?.textContent,
      shown: [...document.querySelectorAll('.code-tabs pre')]
        .filter((el) => el.checkVisibility())
        .map((el) => el.textContent),
    }));

  it('are chosen by arrows, Home and End', async () => {
    const page = await open('start/water/');
    const npm = { chosen: 'npm', focus: 'npm', shown: ['npm install @tea/water'] };
    const pnpm = { chosen: 'pnpm', focus: 'pnpm', shown: ['pnpm add @tea/water'] };
    await page.getByRole('tab', { name: 'npm', exact: true }).focus();
    for (const [key, to] of [
      ['ArrowRight', pnpm],
      ['ArrowRight', npm],
      ['ArrowLeft', pnpm],
      ['Home', npm],
      ['End', pnpm],
      ['ArrowDown', pnpm],
      ['Control+Home', pnpm],
    ] as const) {
      await page.keyboard.press(key);
      expect(await state(page), key).toEqual(to);
    }
    await page.getByRole('tab', { name: 'npm', exact: true }).click();
    expect((await state(page)).chosen).toBe('npm');
    expect(await page.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('tab:1:1:name');
    // One stop for the whole row.
    await page.getByRole('tab', { name: 'npm', exact: true }).focus();
    await page.keyboard.press(TAB);
    expect((await focused(page)).label).toBe('Copy: npm');
  });

  it('go the other way in right to left', async () => {
    const page = await open('ar/');
    await page.getByRole('tab', { name: 'npm', exact: true }).focus();
    await page.keyboard.press('ArrowLeft');
    expect((await state(page)).chosen).toBe('pnpm');
    await page.keyboard.press('ArrowRight');
    expect((await state(page)).chosen).toBe('npm');
  });

  it('all stand on paper, without the header and the lists', async () => {
    const page = await open('start/water/');
    await page.emulateMedia({ media: 'print' });
    expect((await state(page)).shown).toHaveLength(2);
    expect(await page.locator('.tab-name').first().isVisible()).toBe(true);
    for (const part of ['header', '.side', 'aside', '.copy', '[role="tablist"]', '[rel="next"]'])
      expect(await page.locator(part).first().isVisible(), part).toBe(false);
  });
});

describe('paper', () => {
  it.each([GUIDE, 'start/live/'])('gets the light colours, whatever the screen has: %s', async (path) => {
    /** Every colour that is seen now, also in the code and the examples. WebKit keeps old ones in what is hidden. */
    const colours = (page: Page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('html, body, main, main *')]
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const { color, backgroundColor, borderTopColor, borderBottomColor, colorScheme } = getComputedStyle(el);
            return `${el.tagName} ${[color, backgroundColor, borderTopColor, borderBottomColor, colorScheme].join()}`;
          }),
      );
    const still = { reducedMotion: 'reduce' as const };
    const ready = async (page: Page) => {
      if (path !== GUIDE) await page.locator('.run button').first().waitFor();
      return page;
    };
    const light = await ready(await open(path, still));
    await light.emulateMedia({ media: 'print' });
    const right = await colours(light);
    expect(new Set(right).size).toBeGreaterThan(10);
    for (const chosen of [null, 'dark'])
      for (const colorScheme of ['dark', 'light'] as const) {
        const page = await open(path, { ...still, colorScheme }, (page) =>
          page.addInitScript((name) => name && localStorage.setItem('press-theme', name), chosen),
        );
        await ready(page);
        const isDark = (await colours(page)).every((each) => each.endsWith(',dark'));
        expect(isDark).toBe(chosen === 'dark' || colorScheme === 'dark');
        await page.emulateMedia({ media: 'print' });
        await expect.poll(() => colours(page), { message: `${chosen} on ${colorScheme}` }).toEqual(right);
        await page.context().close();
      }
  });
});

describe('copy', () => {
  const stub = (body: string) => (page: Page) =>
    page.addInitScript(
      `window.copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { ${body} } } });`,
    );
  const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied: string[] }).copied);

  it('takes the code, without the lines that go', async () => {
    const page = await open('start/water/', {}, stub('copied.push(text)'));
    const button = page.getByRole('button', { name: 'Copy: src/water.ts' });
    await button.click();
    await button
      .or(page.getByRole('button', { name: 'Copied' }))
      .first()
      .click();
    const text =
      'export const boil = (cups: number) => {\n  const water = cups * 0.2;\n  return { water, degrees: 100 };\n};';
    expect(await copied(page)).toEqual([text, text]);
    await expect.poll(() => page.locator('[data-said]').textContent()).toBe('Copied');
    expect(await page.locator('.copy').first().textContent()).toBe('Copied');
    // Two quick presses end together.
    await expect.poll(() => page.locator('.copy').first().textContent(), { timeout: 4000 }).toBe('Copy');
    await button.waitFor();
  });

  it('ends with no line end when the last lines go, and names tab and file apart', async () => {
    const root = folder({
      'docs/index.md': '```sh a.sh tab=npm remove=2-3\nrm a\nrm b\nrm c\n```\n\n```sh remove=1,3\nx\ny\nz\n```',
    });
    await build(root);
    const own = await serve(join(root, 'dist'), '/');
    try {
      const page = await open(own.url, {}, stub('copied.push(text)'));
      await page.getByRole('button', { name: 'Copy: npm a.sh' }).click();
      await page.getByRole('button', { name: 'Copy: sh' }).click();
      expect(await copied(page)).toEqual(['rm a', 'y']);
    } finally {
      own.close();
    }
  });

  it('selects the code when it is not allowed', async () => {
    const page = await open('bn/start/water/', {}, stub(`throw new Error('no')`));
    await page.locator('.copy').click();
    // WebKit ends a selected block with a line end.
    expect(await page.evaluate(() => getSelection()!.toString())).toMatch(/^export const degrees = 80;\n?$/);
    await expect.poll(() => page.locator('[data-said]').textContent()).toContain('কপি করা যায়নি');
    expect(await page.locator('.copy').textContent()).toBe('কপি');
  });
});

describe('light and dark', () => {
  const save = (value: string) => (page: Page) => page.addInitScript(`localStorage.setItem('press-theme', '${value}')`);
  const button = (page: Page) => page.locator('[data-theme-button]');

  it('is right before the script of the page runs', async () => {
    for (const [saved, colorScheme, dark] of [
      ['dark', 'light', true],
      ['light', 'dark', false],
      ['', 'dark', true],
      ['<b>', 'light', false],
    ] as const) {
      // The script never comes, so what shows is what was there from the start.
      const page = await open(GUIDE, { colorScheme }, async (it) => {
        await save(saved)(it);
        await it.route('**/press.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
      });
      expect(await isDark(page), `${saved} on ${colorScheme}`).toBe(dark);
    }
  });

  it('goes round, says so, and is kept', async () => {
    const page = await open(GUIDE);
    for (const [name, dark] of [
      ['light', false],
      ['dark', true],
      ['as the device', false],
      ['light', false],
      ['dark', true],
    ] as const) {
      await button(page).click();
      await page.getByRole('button', { name: `Theme: ${name}`, exact: true }).waitFor({ timeout: 1000 });
      expect(await isDark(page)).toBe(dark);
    }
    await expect.poll(() => page.locator('[data-said]').textContent()).toBe('Theme: dark');
    await page.goto(`${site.url}bn/`);
    expect(await isDark(page)).toBe(true);
  });

  it('follows the device when nothing else is chosen', async () => {
    const page = await open(GUIDE);
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await isDark(page)).toBe(true);
    await button(page).click();
    expect(await isDark(page)).toBe(false);
  });

  it('is told to other tabs, and to a page that Back brings again', async () => {
    const page = await open(GUIDE);
    const other = await page.context().newPage();
    await other.goto(`${site.url}bn/`);
    await button(other).click();
    await button(other).click();
    await expect.poll(() => isDark(page)).toBe(true);
    await page.evaluate(() => {
      document.documentElement.className = 'light';
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(await isDark(page)).toBe(true);
  });

  it('works for the page when nothing can be saved', async () => {
    const page = await open(GUIDE, {}, (it) =>
      it.addInitScript(`Object.defineProperty(window, 'localStorage', { get() { throw new Error('no'); } })`),
    );
    await button(page).click();
    await button(page).click();
    expect(await isDark(page)).toBe(true);
  });
});

it('shows the boxes of a list as our own, and not faded', async () => {
  const boxes = (await open(GUIDE)).locator('.guide li input:disabled');
  expect(await boxes.count()).toBe(2);
  for (const box of await boxes.all())
    expect(await box.evaluate((el) => [getComputedStyle(el).appearance, getComputedStyle(el).opacity])).toEqual([
      'none',
      '1',
    ]);
});

describe('without a script', () => {
  it('everything can be read and reached', async () => {
    const page = await open('start/water/', { ...phone, javaScriptEnabled: false });
    for (const text of ['npm install @tea/water', 'pnpm add @tea/water']) await page.getByText(text).waitFor();
    expect(await page.locator('.tab-name').allTextContents()).toEqual(['npm', 'pnpm']);
    expect(await page.locator('.tab-name').first().isVisible()).toBe(true);
    // No button that does nothing.
    expect(await page.locator('button:visible').count()).toBe(0);
    const link = page.locator('.side a', { hasText: 'Cups' });
    expect(await link.isVisible()).toBe(false);
    await page.locator('.side summary').click();
    await link.click();
    await page.waitForURL('**/start/cups/');
    await page.locator('header summary').click();
    await page.getByRole('link', { name: 'বাংলা' }).click();
    // The same guide, which is not translated.
    await page.waitForURL('**/bn/start/cups/');
    expect(await page.getByRole('note').isVisible()).toBe(true);
  });

  it('the side list stands beside the text on a wide screen', async () => {
    const page = await open('start/water/', { javaScriptEnabled: false });
    const box = await page.locator('.side a', { hasText: 'Cups' }).boundingBox();
    expect(box!.height).toBeGreaterThan(20);
    expect(await page.locator('.side summary').isVisible()).toBe(false);
  });

  it('nothing stays hidden when only the script did not arrive', async () => {
    const page = await open('start/water/', {}, (it) => it.route('**/live.js*', (route) => route.abort()));
    await expect.poll(() => page.locator('.code-tabs pre:visible').count()).toBe(2);
    expect(await page.locator('button:visible').count()).toBe(0);
    errors = [];
  });
});

describe('the size', () => {
  it.each([320, 768, 1408])('of %i pixels needs no scrolling sideways', async (width) => {
    for (const path of PAGES) {
      const page = await open(path, { viewport: { width, height: 800 } });
      expect(await sideways(page), path).toBe(0);
      if (width === 320) {
        await page.locator('.side summary').click();
        await page.locator('header summary').click();
        expect(await sideways(page), `${path} with its menus`).toBe(0);
      }
    }
  });

  it.each([320, 768, 1408])('of %i pixels has room for text twice as large', async (width) => {
    for (const path of ['', GUIDE, 'bn/start/water/', 'ar/']) {
      const page = await open(path, { viewport: { width, height: 800 } });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      expect(await sideways(page), path).toBe(0);
      // Nothing is cut off in a box of a fixed size.
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll('header *, .side *, main *')]
          .filter(
            (el) =>
              el instanceof HTMLElement &&
              !el.classList.contains('sr-only') &&
              getComputedStyle(el).overflowY === 'hidden' &&
              el.scrollHeight > el.clientHeight,
          )
          .map((el) => el.outerHTML),
      );
      expect(cut).toEqual([]);
    }
  });

  it('lets a line have at most 68 characters', async () => {
    const page = await open(GUIDE);
    const widths = await page.evaluate(() => {
      const ruler = document.querySelector('.guide h2 + p')!;
      const zero = document.createElement('span');
      zero.textContent = '0'.repeat(68);
      ruler.append(zero);
      const most = zero.getBoundingClientRect().width;
      zero.remove();
      return [...document.querySelectorAll('.guide > p:not(h1 + p)')].map(
        (p) => p.getBoundingClientRect().width / most,
      );
    });
    for (const width of widths) expect(width).toBeLessThanOrEqual(1.02);
  });
});

it('moves only Latin letters of the title closer', async () => {
  for (const [title, spacing] of [
    ['Tea', /^-/],
    ['চায়ের দোকান', /^normal$/],
    ['شاي', /^normal$/],
  ] as const) {
    const root = folder({ 'docs/index.md': '# A', 'press.config.js': settings({ title }) });
    await build(root);
    const own = await serve(join(root, 'dist'), '/');
    try {
      const page = await open(own.url);
      const link = page.locator('header a').first();
      expect(await link.textContent()).toBe(title);
      expect(await link.evaluate((el) => getComputedStyle(el).letterSpacing), title).toMatch(spacing);
    } finally {
      own.close();
    }
  }
});

describe('what the reader asks of the device', () => {
  it('nothing moves with reduced motion', async () => {
    const page = await open(GUIDE, { reducedMotion: 'reduce' });
    const moving = await page.evaluate(
      () =>
        [...document.querySelectorAll('*')].filter((el) => {
          const { transitionDuration, animationDuration } = getComputedStyle(el);
          return /[1-9]/.test(transitionDuration + animationDuration);
        }).length,
    );
    expect(moving).toBe(0);
  });

  it('what is chosen can be seen in forced colours', async () => {
    const page = await open('start/water/', { forcedColors: 'active' });
    if (!(await page.evaluate(() => matchMedia('(forced-colors: active)').matches))) return;
    for (const chosen of ['.side .row[aria-current]', '[role="tab"][aria-selected="true"]', '.guide ins'])
      expect(await page.locator(chosen).evaluate((el) => getComputedStyle(el).outlineStyle), chosen).toBe('solid');
  });
});

describe('on this page', () => {
  it('marks the heading that is read', async () => {
    const page = await open(GUIDE);
    const current = () => page.locator('.contents-list [aria-current="true"]').allTextContents();
    expect(await current()).toEqual(['A long line of code']);
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Every note' }).click();
    await expect.poll(current).toEqual(['Every note']);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(current).toEqual(['The third']);
  });

  it('finds headings in other letters', async () => {
    const page = await open('bn/start/water/', { viewport: { width: 1408, height: 300 } });
    await page.locator('.contents-list a').last().click();
    await expect.poll(() => page.locator('.contents-list [aria-current]').textContent()).toBe('সময়');
  });
});

describe('other languages', () => {
  const href = (page: Page, language: string) =>
    page
      .locator('header details')
      .getByText(language)
      .evaluate((el) => (el as HTMLAnchorElement).href.replace(location.origin, ''));

  it('has the original where a guide is not translated, and says so', async () => {
    const page = await open('ar/start/water/');
    expect(await page.getByRole('note').first().textContent()).toBe(
      'This guide is not translated yet. You see the original.',
    );
    const directions = await page.evaluate(() =>
      ['html', '.guide h1', '.guide pre', '.side a'].map(
        (each) => getComputedStyle(document.querySelector(each)!).direction,
      ),
    );
    expect(directions).toEqual(['rtl', 'ltr', 'ltr', 'rtl']);
    expect(await page.locator('.guide h1').evaluate((el) => el.closest('[lang]')!.getAttribute('lang'))).toBe('en');
    const latin = await open('bn/start/everything/');
    expect(await latin.getByRole('note').first().textContent()).toContain('অনুবাদ করা হয়নি');
  });

  it('keeps the section in the menu, where the other page has the same ones', async () => {
    const page = await open(`${GUIDE}#every-note`);
    expect(await href(page, 'বাংলা')).toBe('/tea-shop/bn/start/everything/#every-note');
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link').first().click();
    await expect.poll(() => href(page, 'বাংলা')).toBe(`/tea-shop/bn/start/everything/${new URL(page.url()).hash}`);
    await page.locator('header summary').click();
    await page.getByRole('link', { name: 'বাংলা' }).click();
    await page.waitForURL(/\/bn\/start\/everything\/#./);
  });

  it('leaves the section out where that is not sure', async () => {
    const page = await open('start/water/#nothing');
    expect(await href(page, 'বাংলা')).toBe('/tea-shop/bn/start/water/');
  });
});

/** Browsers without speculation rules load a page when it is opened, as ever. */
it.runIf(name === 'chromium')(
  'fetches a page of the site when someone points at its link, and runs nothing',
  async () => {
    const root = folder({
      'press.config.js': settings({ base: '/a(b)/' }),
      'docs/index.md': '# A\n\n[live](live.md) [below](#below) [out](OTHER)\n\n## Below'.replace('OTHER', site.url),
      'docs/live.md': '# B\n\n```tsx live\nexport default () => <p>Runs</p>;\n```',
    });
    const { policy } = await build(root);
    const own = await serve(join(root, 'dist'), '/a(b)/', { policy });
    try {
      const seen: string[] = [];
      const page = await open(own.url, {}, async (it) => {
        it.context().on('request', (request) => seen.push(request.url()));
      });
      seen.length = 0;
      for (const text of ['below', 'out', 'live']) {
        await page.locator('.guide').getByRole('link', { name: text }).hover();
        await page.waitForTimeout(600);
      }
      expect(seen).toEqual([`${own.url}live/`]);
      await page.locator('.guide').getByRole('link', { name: 'live' }).click();
      await page.getByText('Runs', { exact: true }).waitFor();
    } finally {
      own.close();
    }
  },
);

it('an address that moved leads on', async () => {
  const page = await open('cups/');
  await page.waitForURL('**/start/cups/#small-cups');
  expect(await page.locator('h1').textContent()).toBe('Cups');
});
