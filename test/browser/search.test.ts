// The search in a real browser, as a server with a strict Content Security Policy would send it.
import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import axe from 'axe-core';
import { type Browser, type BrowserContextOptions, chromium, firefox, type Page, webkit } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { build } from '../../src/build/index.js';
import type { Config } from '../../src/index.js';
import { folder, settings } from '../folder.js';
import { isDropped, isError, serve } from '../serve.js';

const name = inject('browser');
const TAB = name === 'webkit' ? 'Alt+Tab' : 'Tab';
let browser: Browser;
beforeAll(async () => {
  browser = await { chromium, firefox, webkit }[name].launch();
});
afterAll(() => browser?.close());

let site: Awaited<ReturnType<typeof serve>> | undefined;
let errors: string[] = [];
afterEach(async () => {
  for (const context of browser.contexts()) await context.close();
  site?.close();
  site = undefined;
  const told = errors;
  errors = [];
  expect(told).toEqual([]);
});

const LONG = 'Leaves and water. '.repeat(300);
const FILES = {
  'docs/index.md': '# Tea\n\nMake [good](cups.md) tea.',
  'docs/cups.md': `# Cups\n\n${LONG}\n\n## Small cups\n\nA small cup holds one [sip](index.md).\n\n${LONG}\n\n## Large cups\n\nFor a **whole** pot.\n\n${LONG}`,
  'docs/many.md': Array.from({ length: 30 }, (_, at) => `## Part ${at + 1}\n\nKettle`).join('\n\n'),
  'docs/bn/index.md': '# চা\n\n## বাড়িতে\n\nবাড়ির ক্ষমতা ও জ্ঞান। ಕ್ಷಮೆ',
  'docs/ar/index.md': '# شاي\n\nالشَّايُ الأخضر',
};
const LANGUAGES: Config['languages'] = {
  en: { name: 'English' },
  bn: { name: 'বাংলা', from: 'bn' },
  ar: { name: 'العربية', from: 'ar' },
};

interface Options extends BrowserContextOptions {
  files?: Record<string, string>;
  prepare?: (page: Page) => Promise<unknown>;
}
async function open(path = '', { files = FILES, prepare, ...options }: Options = {}) {
  const languages = files === FILES ? { languages: LANGUAGES } : {};
  const root = folder({ 'press.config.js': settings({ base: '/tea/', ...languages }), ...files });
  // For what the settings import.
  symlinkSync(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(root, 'node_modules'));
  const { policy } = await build(root);
  site = await serve(join(root, 'dist'), '/tea/', { policy });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
    ...options,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => isDropped(String(error)) || errors.push(String(error)));
  page.on('console', (message) => isError(message) && errors.push(message.text()));
  await prepare?.(page);
  await page.goto(site.url + path);
  return page;
}
const button = (page: Page) => page.locator('header').getByRole('button', { name: 'Search' });
const box = (page: Page) => page.locator('dialog.press-search');
const field = (page: Page) => page.getByRole('combobox');
const hits = (page: Page) => page.getByRole('option');
const said = (page: Page) => page.locator('.press-search [role="status"]');
/** The one that Enter opens. */
const current = (page: Page) => page.locator('[role="option"][aria-selected="true"] b').allTextContents();
const isFocused = (page: Page, selector: string) =>
  page.evaluate((each) => !!document.activeElement?.matches(each), selector);
const topOf = (page: Page, id: string) =>
  page.evaluate((each) => Math.round(document.getElementById(each)!.getBoundingClientRect().top), id);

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

it('finds a guide that is not translated, in its own language', async () => {
  const page = await open('bn/');
  await page.keyboard.press('/');
  await page.keyboard.type('pot');
  await expect.poll(() => hits(page).count()).toBe(1);
  expect(
    await hits(page)
      .first()
      .evaluate((el) => el.closest('[lang]')!.getAttribute('lang')),
  ).toBe('en');
  await accessible(page, 'the results');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/tea/bn/cups/#large-cups');
  await page.keyboard.press('/');
  await field(page).fill('চা');
  await expect.poll(() => hits(page).count()).toBeGreaterThan(0);
  expect(
    await hits(page)
      .first()
      .evaluate((el) => el.closest('[lang]')!.getAttribute('lang')),
  ).toBe('bn');
});

describe('the keyboard', () => {
  it('opens it with Ctrl+K only, once / and F are turned off', async () => {
    const files = Object.fromEntries(Array.from({ length: 50 }, (_, at) => [`docs/page${at}.md`, `# Page ${at}`]));
    const page = await open('page1/', { files });
    const sign = page.locator('header [data-search-button] > [aria-hidden]:last-child');
    const find = page.locator('.side .find input');
    const choice = page.getByRole('checkbox', { name: 'Use the keys / and F' });
    expect(await sign.isVisible()).toBe(true);
    await page.keyboard.press('/');
    expect(await choice.isChecked()).toBe(true);
    await accessible(page, 'the box');
    expect(await choice.evaluate((box) => getComputedStyle(box).appearance)).toBe('none');
    // It is reached with the keyboard too.
    await page.keyboard.press(TAB);
    expect(await isFocused(page, '[data-one-key]')).toBe(true);
    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    const isOff = async () => {
      expect(await sign.isVisible()).toBe(false);
      expect(await page.locator('.side .find > .key').isVisible()).toBe(false);
      expect(await button(page).getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K');
      expect(await find.getAttribute('aria-keyshortcuts')).toBeNull();
      await page.locator('h1').click();
      await page.keyboard.press('/');
      await page.keyboard.press('f');
      expect(await box(page).isVisible()).toBe(false);
      expect(await isFocused(page, '.find input')).toBe(false);
    };
    await isOff();
    await page.reload();
    await isOff();
    await page.keyboard.press('Control+K');
    expect(await box(page).isVisible()).toBe(true);
    await choice.check();
    await page.keyboard.press('Escape');
    expect(await sign.isVisible()).toBe(true);
    await page.locator('h1').click();
    await page.keyboard.press('f');
    expect(await isFocused(page, '.find input')).toBe(true);
  });

  it('opens it with /, and goes to a section of another page and back', async () => {
    const page = await open();
    await page.keyboard.press('/');
    expect(await isFocused(page, '.press-search .field input')).toBe(true);
    await page.keyboard.type('small');
    await expect.poll(() => current(page)).toEqual(['Cups, Small cups']);
    expect(await field(page).inputValue()).toBe('small');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/tea/cups/#small-cups');
    expect(await box(page).isVisible()).toBe(false);
    await expect.poll(() => topOf(page, 'small-cups')).toBe(16);
    // As after any link to a section: the Tab key goes on from there.
    await page.keyboard.press(TAB);
    expect(await page.evaluate(() => document.activeElement!.textContent)).toBe('sip');
    await page.goBack();
    await page.waitForURL('**/tea/');
    expect(await box(page).isVisible()).toBe(false);
    await page.keyboard.press('/');
    await field(page).fill('small');
    await expect.poll(() => hits(page).count()).toBe(1);
  });

  it('goes to a section of the same page', async () => {
    const page = await open('cups/');
    await button(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('sip');
    await expect.poll(() => hits(page).count()).toBe(1);
    await page.keyboard.press('Enter');
    expect(await box(page).isVisible()).toBe(false);
    await expect.poll(() => topOf(page, 'small-cups')).toBe(16);
    await page.keyboard.press(TAB);
    expect(await page.evaluate(() => document.activeElement!.textContent)).toBe('sip');
    // The same one once more, after the reader went on.
    await page.evaluate(() => scrollTo(0, 0));
    await page.keyboard.press('/');
    await page.keyboard.type('sip');
    await page.keyboard.press('Enter');
    await expect.poll(() => topOf(page, 'small-cups')).toBe(16);
  });

  it('moves through the results, round from the last to the first', async () => {
    const page = await open();
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('cups');
    await expect.poll(() => current(page)).toEqual(['Cups']);
    const names = await hits(page).locator('b').allTextContents();
    expect(names).toEqual(['Cups', 'Cups, Small cups', 'Cups, Large cups']);
    for (const [key, at] of [
      ['ArrowDown', 1],
      ['ArrowDown', 2],
      ['ArrowDown', 0],
      ['ArrowUp', 2],
    ] as const) {
      await page.keyboard.press(key);
      expect(await current(page)).toEqual([names[at]]);
      // What a screen reader reads.
      const active = await field(page).getAttribute('aria-activedescendant');
      expect(await page.locator(`[id="${active}"] b`).textContent()).toBe(names[at]);
      expect(await isFocused(page, '.press-search .field input')).toBe(true);
    }
    // More letters begin again at the best one.
    await page.keyboard.type(' whole');
    expect(await current(page)).toEqual(['Cups, Large cups']);
  });

  it('keeps the current result in view in a long list, and tells how many there are', async () => {
    const page = await open();
    await page.keyboard.press('/');
    await page.keyboard.type('kettle');
    await expect.poll(() => said(page).textContent()).toBe('Results: 30. The best 20 are shown.');
    await page.keyboard.press('ArrowUp');
    expect(await current(page)).toEqual(['Many, Part 20']);
    const inView = await page.evaluate(() => {
      const list = document.querySelector('.hits')!.getBoundingClientRect();
      const hit = document.querySelector('[aria-selected="true"]')!.getBoundingClientRect();
      return hit.top >= list.top - 1 && hit.bottom <= list.bottom + 1;
    });
    expect(inView).toBe(true);
  });

  it('closes it with Escape, and the focus goes back', async () => {
    const page = await open();
    await button(page).focus();
    await page.keyboard.press('Enter');
    // Nothing behind it can be reached.
    for (let step = 0; step < 4; step++) {
      await page.keyboard.press(TAB);
      expect(await isFocused(page, 'main *, header *')).toBe(false);
    }
    await field(page).focus();
    await page.keyboard.press('Escape');
    expect(await box(page).isVisible()).toBe(false);
    expect(await isFocused(page, 'header [data-search-button]')).toBe(true);
  });

  it('opens a new tab with Ctrl or Command and Enter, and stays', async () => {
    const page = await open();
    await page.keyboard.press('/');
    await page.keyboard.type('sip');
    await expect.poll(() => hits(page).count()).toBe(1);
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      page.keyboard.press('ControlOrMeta+Enter'),
    ]);
    await other.waitForURL('**/tea/cups/#small-cups');
    expect(page.url()).toBe(site!.url);
    expect(await box(page).isVisible()).toBe(true);
  });

  it('types a / where something can be typed', async () => {
    const page = await open();
    await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const [input, area, edit] = [
        document.createElement('input'),
        document.createElement('textarea'),
        document.createElement('p'),
      ];
      edit.contentEditable = 'true';
      const inside = document.createElement('div');
      inside.attachShadow({ mode: 'open' }).append(document.createElement('input'));
      main.append(input, area, edit, inside);
    });
    for (const selector of ['main input', 'main textarea', 'main [contenteditable]']) {
      await page.locator(selector).first().focus();
      await page.keyboard.press('/');
      await page.keyboard.press('ControlOrMeta+k');
      expect(await box(page).isVisible(), selector).toBe(false);
    }
    expect(await page.locator('main textarea').inputValue()).toBe('/');
    await page.locator('main div input').last().focus();
    await page.keyboard.press('/');
    expect(await box(page).isVisible()).toBe(false);
    await page.locator('h1').click();
    await page.keyboard.press('/');
    expect(await box(page).isVisible()).toBe(true);
    // In the box itself it is a sign like others.
    await page.keyboard.type('a/b');
    expect(await field(page).inputValue()).toBe('a/b');
  });

  it.each([
    ['Ctrl+K', { key: 'k', code: 'KeyK', ctrlKey: true }, true],
    ['Cmd+K', { key: 'k', code: 'KeyK', metaKey: true }, true],
    ['with Caps Lock', { key: 'K', code: 'KeyK', ctrlKey: true }, true],
    ['in Bangla', { key: 'ক', code: 'KeyK', ctrlKey: true }, true],
    ['in Russian', { key: 'л', code: 'KeyK', metaKey: true }, true],
    ['where another Latin letter is there', { key: 't', code: 'KeyK', ctrlKey: true }, false],
    ['of an input method', { key: 'Process', code: 'KeyK', ctrlKey: true }, false],
    ['with Shift', { key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true }, false],
    ['with Alt', { key: 'k', code: 'KeyK', ctrlKey: true, altKey: true }, false],
    ['K alone', { key: 'k', code: 'KeyK' }, false],
    ['/', { key: '/', code: 'Slash' }, true],
    ['/ with Shift', { key: '/', code: 'Digit7', shiftKey: true }, true],
    ['/ with AltGr', { key: '/', code: 'KeyQ', ctrlKey: true, altKey: true }, true],
    ['Ctrl+/', { key: '/', code: 'Slash', ctrlKey: true }, false],
    ['Cmd+/', { key: '/', code: 'Slash', metaKey: true }, false],
  ])('knows the keys: %s', async (_, how, opens) => {
    const page = await open();
    const press = (selector: string) =>
      page
        .locator(selector)
        .evaluate(
          (el, init) => el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })),
          how,
        );
    // What we do not take, the browser does.
    expect(await press('body')).toBe(!opens);
    expect(await box(page).isVisible()).toBe(opens);
    if (!opens) await button(page).click();
    await page.keyboard.type('tea');
    await expect.poll(() => hits(page).count()).toBeGreaterThan(0);
    // In the box it is the same, but a / is a sign to type.
    const selects = opens && how.key !== '/';
    expect(await press('.press-search .field input')).toBe(!selects);
    const selected = () =>
      field(page).evaluate((el) => {
        const { selectionStart, selectionEnd } = el as HTMLInputElement;
        return selectionEnd! - selectionStart!;
      });
    expect(await selected()).toBe(selects ? 3 : 0);
  });

  it('does not choose while letters are put together', async () => {
    const page = await open('bn/');
    await page.keyboard.press('/');
    await field(page).fill('ক্ষ');
    await expect.poll(() => hits(page).count()).toBe(1);
    const press = (key: string, how: object) =>
      field(page).evaluate(
        (el, init) => el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })),
        { key, ...how },
      );
    expect(await press('Enter', { isComposing: true })).toBe(true);
    expect(await press('ArrowDown', { isComposing: true })).toBe(true);
    // Safari ends the composition first.
    expect(await press('Enter', { keyCode: 229 })).toBe(true);
    expect(await box(page).isVisible()).toBe(true);
    expect(await press('Enter', {})).toBe(false);
    await page.waitForURL('**/tea/bn/#**');
  });
});

describe('loading', () => {
  const FILE = '**/assets/search-*';

  it('begins when it is first opened, once', async () => {
    const asked: string[] = [];
    const page = await open('', {
      prepare: async (it) => it.on('request', (request) => asked.push(new URL(request.url()).pathname)),
    });
    const loaded = () => asked.filter((path) => path.includes('search')).length;
    expect(loaded()).toBe(0);
    await page.keyboard.press('/');
    await expect.poll(() => box(page).getAttribute('data-state')).toBe('ready');
    await page.keyboard.press('Escape');
    await button(page).click();
    await page.keyboard.type('tea');
    await expect.poll(() => hits(page).count()).toBeGreaterThan(0);
    expect(loaded()).toBe(1);
    // An empty box says nothing.
    await field(page).fill('');
    expect(await page.getByRole('listbox').isVisible()).toBe(false);
    await page.waitForTimeout(500);
    expect(await said(page).textContent()).toBe('');
  });

  it('keeps what was typed before it is there', async () => {
    let send = () => {};
    const sent = new Promise<void>((resolve) => {
      send = resolve;
    });
    const page = await open('', { prepare: (it) => it.route(FILE, (route) => sent.then(() => route.continue())) });
    await page.keyboard.press('/');
    await page.keyboard.type('sma');
    await page.getByText('Loading').waitFor();
    // Too early to go anywhere.
    await page.keyboard.press('Enter');
    await page.keyboard.type('ll');
    send();
    await expect.poll(() => current(page)).toEqual(['Cups, Small cups']);
    expect(await field(page).inputValue()).toBe('small');
    expect(await page.getByText('Loading').isVisible()).toBe(false);
  });

  it('says so when it fails, and tries again', async () => {
    let isBroken = true;
    const page = await open('', {
      prepare: (it) => it.route(FILE, (route) => (isBroken ? route.abort() : route.continue())),
    });
    await page.keyboard.press('/');
    await page.keyboard.type('small');
    const again = page.getByRole('alert').getByRole('button', { name: 'Try again' });
    await again.waitFor();
    await accessible(page, 'failed');
    await again.click();
    await again.waitFor();
    isBroken = false;
    await page.keyboard.press(TAB);
    await again.press('Enter');
    await expect.poll(() => current(page)).toEqual(['Cups, Small cups']);
    expect(await isFocused(page, '.press-search .field input')).toBe(true);
    expect(await again.isVisible()).toBe(false);
    // The browser tells of each file that did not come.
    errors = errors.filter((text) => !/failed|blocked|load/i.test(text));
  });
});

describe('the pointer', () => {
  it('opens and closes it, and chooses', async () => {
    const page = await open();
    await button(page).click();
    await page.keyboard.type('cups');
    await expect.poll(() => hits(page).count()).toBe(3);
    await hits(page).nth(1).hover();
    expect(await current(page)).toEqual(['Cups, Small cups']);
    // A text that is selected up to the outside does not close it.
    await field(page).hover();
    await page.mouse.down();
    await page.mouse.move(20, 700);
    await page.mouse.up();
    expect(await box(page).isVisible()).toBe(true);
    await page.mouse.click(20, 700);
    expect(await box(page).isVisible()).toBe(false);
    expect(await isFocused(page, 'header [data-search-button]')).toBe(true);
    await button(page).click();
    // What was typed is selected, so new words take its place.
    await page.keyboard.type('sip');
    await expect.poll(() => hits(page).count()).toBe(1);
    await hits(page).click();
    await page.waitForURL('**/tea/cups/#small-cups');
  });

  it('opens a new tab as with any link', async () => {
    const page = await open();
    await button(page).click();
    await page.keyboard.type('sip');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      hits(page).click({ modifiers: ['ControlOrMeta'] }),
    ]);
    await other.waitForURL('**/tea/cups/#small-cups');
    expect(await box(page).isVisible()).toBe(true);
  });
});

describe('the look', () => {
  /** Where the box and its button are. */
  const places = (page: Page) =>
    page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON() as DOMRect;
      return {
        box: rect('.press-search .panel'),
        button: rect('header [data-search-button]'),
        width: document.documentElement.clientWidth,
      };
    });

  it('has its pointed corner at the button', async () => {
    const page = await open('cups/');
    await button(page).click();
    const { box: at, button: from } = await places(page);
    expect(at.right).toBeCloseTo(from.right, 0);
    expect(at.top).toBeCloseTo(from.bottom + 8, 0);
    expect(at.width).toBe(560);
    const corners = await page.locator('.press-search .panel').evaluate((el) => {
      const { borderTopRightRadius, borderTopLeftRadius } = getComputedStyle(el);
      return [borderTopLeftRadius, borderTopRightRadius];
    });
    expect(corners).toEqual(['14px', '2px']);
    // And in the window when the button is far above.
    await page.keyboard.press('Escape');
    await page.evaluate(() => scrollTo(0, 1000));
    await page.keyboard.press('/');
    expect((await places(page)).box.top).toBeGreaterThanOrEqual(8);
    expect((await places(page)).box.top).toBeLessThanOrEqual(at.top);
    expect(await page.evaluate(() => scrollY)).toBe(1000);
    // The page does not move behind it, neither over the veil nor at the end of a list.
    await page.keyboard.type('kettle');
    await expect.poll(() => hits(page).count()).toBe(20);
    for (const [x, y] of [
      [100, 600],
      [at.left + 50, 300],
    ] as const) {
      await page.mouse.move(x, y);
      for (let step = 0; step < 4; step++) await page.mouse.wheel(0, 2000);
      // A browser takes what follows at once for the same turn of the wheel.
      await page.waitForTimeout(1000);
    }
    await expect.poll(() => page.locator('.hits').evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
    expect(await page.evaluate(() => scrollY)).toBe(1000);
  });

  it('keeps its height while the results are counted', async () => {
    const page = await open();
    await page.keyboard.press('/');
    await expect.poll(() => box(page).getAttribute('data-state')).toBe('ready');
    /** How high it is at once. */
    const type = (words: string) =>
      field(page).evaluate((el, value) => {
        (el as HTMLInputElement).value = value;
        el.dispatchEvent(new Event('input'));
        return document.querySelector('.press-search .panel')!.getBoundingClientRect().height;
      }, words);
    for (const [words, count] of [
      ['cups', 3],
      ['cups w', 3],
      ['sip', 1],
    ] as const) {
      const before = await type(words);
      await expect.poll(() => said(page).textContent()).toBe(`Results: ${count}`);
      expect((await places(page)).box.height, words).toBe(before);
    }
    // What is still true stays there.
    await type('nope');
    await expect.poll(() => said(page).textContent()).toContain('No guide');
    const { height } = (await places(page)).box;
    expect(await type('nopes')).toBe(height);
    expect(await said(page).textContent()).toContain('No guide');
  });

  it('says above the results that none has all the words', async () => {
    for (const [path, words, line] of [
      ['', 'whole pot dialgo', 'No section has all of these words. These have some of them.'],
      ['bn/', 'বাড়ির ক্ষমতা কোথায়', 'সব শব্দ একসঙ্গে কোথাও নেই। এগুলোতে কিছু শব্দ আছে।'],
    ] as const) {
      const page = await open(path);
      await page.keyboard.press('/');
      await field(page).fill(words);
      await expect.poll(() => said(page).textContent()).toBe(line);
      expect(await hits(page).count()).toBeGreaterThan(0);
      const top = (selector: string) =>
        page.locator(`.press-search ${selector}`).evaluate((el) => el.getBoundingClientRect().top);
      const order = await Promise.all(['.field', '[role="status"]', '.hits', '.keys'].map(top));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      await accessible(page, words);
      // With all the words it is as always.
      await field(page).fill(words.split(' ')[0]!);
      await expect.poll(() => said(page).textContent()).not.toBe(line);
      expect(await top('.hits')).toBeLessThan(await top('[role="status"]'));
      await page.context().close();
      site!.close();
    }
  });

  it.each([
    [800, 1],
    [400, 2],
  ])('takes the room of the window, not of what is magnified: %i pixels, %i times', async (height, scale) => {
    const prepare = (page: Page) =>
      page.addInitScript(
        (each) => Object.defineProperty(window, 'visualViewport', { value: Object.assign(new EventTarget(), each) }),
        { height, scale },
      );
    const page = await open('', { prepare });
    await page.keyboard.press('/');
    const room = () => box(page).evaluate((el) => el.style.getPropertyValue('--room'));
    await expect.poll(room).toBe('800px');
    // The keyboard of a phone comes.
    await page.evaluate((at) => {
      Object.assign(visualViewport!, { height: 300 / at }).dispatchEvent(new Event('resize'));
    }, scale);
    expect(await room()).toBe('300px');
  });

  it('marks whole letters in every browser', async () => {
    const page = await open('bn/');
    await page.keyboard.press('/');
    for (const [typed, letter] of [
      ['ক', 'ক্ষ'],
      ['জ', 'জ্ঞা'],
      // Browsers join these in some scripts, but not in this one.
      ['ಕ', 'ಕ್ಷ'],
    ] as const) {
      await field(page).fill(typed);
      await expect.poll(() => page.locator('.hit mark').allTextContents()).toEqual([letter]);
    }
  });

  it('is the other way round in right to left', async () => {
    const page = await open('ar/');
    await button(page).click();
    const { box: at, button: from } = await places(page);
    expect(at.left).toBeCloseTo(from.left, 0);
    await page.keyboard.type('الشاي');
    await expect.poll(() => page.locator('.hit mark').allTextContents()).toEqual(['الشَّايُ']);
    await accessible(page, 'ar/');
  });

  it.each(['light', 'dark'] as const)('axe finds nothing in %s', async (colorScheme) => {
    const page = await open('', { colorScheme });
    await button(page).click();
    await accessible(page, 'empty');
    await page.keyboard.type('cups');
    await expect.poll(() => said(page).textContent()).toBe('Results: 3');
    await accessible(page, 'results');
    await page.keyboard.type('nope');
    await expect.poll(() => said(page).textContent()).toContain('No guide has all of these words.');
    expect(await page.getByRole('listbox').isVisible()).toBe(false);
    await accessible(page, 'none');
  });

  it('has all of the width on a phone, and closes by touch', async () => {
    const page = await open('bn/', { viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.locator('header [data-search-button]').tap();
    await field(page).fill('বা\u09a1\u09bcি');
    await expect.poll(() => said(page).textContent()).toMatch(/^ফলাফল: [১1]$/);
    const { box: at, button: from, width } = await places(page);
    expect([at.left, width - at.right]).toEqual([12, 12]);
    expect(at.top).toBeCloseTo(from.bottom + 8, 0);
    await accessible(page, 'bn/');
    await page.getByRole('button', { name: 'বন্ধ করুন' }).tap();
    expect(await box(page).isVisible()).toBe(false);
    await page.locator('header [data-search-button]').tap();
    await hits(page).tap();
    await expect.poll(() => decodeURIComponent(new URL(page.url()).hash)).toBe('#বাড়িতে');
  });

  it.each([320, 640, 700, 1024])('stays inside a window of %i pixels, also with large text', async (width) => {
    const page = await open('cups/', { viewport: { width, height: 500 } });
    for (const size of ['100%', '200%']) {
      await page.evaluate((each) => {
        document.documentElement.style.fontSize = each;
      }, size);
      await page.evaluate(() => scrollTo(0, 0));
      await button(page).click();
      await field(page).fill('a');
      await expect.poll(() => hits(page).count()).toBeGreaterThan(5);
      const { box: at } = await places(page);
      expect(at.left, size).toBeGreaterThanOrEqual(0);
      expect(at.right, size).toBeLessThanOrEqual(width);
      expect(at.bottom, size).toBeLessThanOrEqual(500);
      await page.keyboard.press('Escape');
    }
  });

  it('shows texts as texts', async () => {
    const files = { 'docs/index.md': '# <img src=x onerror=alert(1)>\n\n## <b>x</b>\n\n`<i>tea</i>`' };
    const page = await open('', { files });
    await page.keyboard.press('/');
    await page.keyboard.type('tea');
    await expect.poll(() => hits(page).locator('b').textContent()).toBe('<img src=x onerror=alert(1)>, <b>x</b>');
    expect(await page.locator('.hit img, .hit i').count()).toBe(0);
  });
});

it('leaves the classes of the site alone', async () => {
  const mine = ['search', 'panel', 'hits', 'hit', 'said', 'keys', 'field', 'skip'];
  const files = {
    'docs/index.md': '# Tea\n\nLeaves.\n\n```sh tab=npm\nnpm i\n```\n\n```sh tab=pnpm\npnpm add\n```',
    'docs/b.md': '# B',
    'press.config.js': `import { html } from '@brishstack/web/html';
export default {
  base: '/tea/',
  parts: {
    Side: () => html\`<div id="mine">
      ${mine.map((each) => `<p class="${each}">${each}</p>`).join('')}
      <div class="code"><p class="caption">Mine</p></div>
    </div>\`,
  },
};`,
  };
  const page = await open('', { files });
  for (const each of mine) {
    const styles = await page.locator(`#mine .${each}`).evaluate((el) => {
      const { position, display, padding } = getComputedStyle(el);
      return [position, display, padding];
    });
    expect.soft(styles, each).toEqual(['static', 'block', '0px']);
  }
  await page.getByRole('tab', { name: 'pnpm' }).click();
  expect(await page.getByText('pnpm add').isVisible()).toBe(true);
  await button(page).click();
  await page.keyboard.type('leaves');
  await expect.poll(() => page.locator('.press-search mark').allTextContents()).toEqual(['Leaves']);
});

it('leaves the keys of a live example alone', async () => {
  const example = `import { Select } from '@brishstack/ui/select';
export default () => (
  <>
    <input aria-label="Name" />
    <button type="button">Plain</button>
    <Select.Root>
      <Select.Trigger aria-label="Roast" />
      <Select.Content>
        <Select.Item value="light">Light</Select.Item>
      </Select.Content>
    </Select.Root>
  </>
);`;
  const files = { 'docs/index.md': `# Tea\n\n\`\`\`tsx live\n${example}\n\`\`\`\n\nLeaves.` };
  const page = await open('', { files });
  const name = page.getByRole('textbox', { name: 'Name' });
  await name.focus();
  await page.keyboard.press('/');
  expect(await name.inputValue()).toBe('/');
  await page
    .getByRole('combobox', { name: 'Roast' })
    .or(page.getByRole('button', { name: 'Roast' }))
    .first()
    .click();
  await page.getByRole('option', { name: 'Light' }).waitFor();
  await page.keyboard.press('/');
  expect(await box(page).isVisible()).toBe(false);
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('/');
  await page.keyboard.type('leaves');
  await expect.poll(() => page.locator('.hit mark').allTextContents()).toEqual(['Leaves']);
});

const beside = fileURLToPath(new URL('../../..', import.meta.url));
const names = ['js', 'css', 'primitives', 'ui', 'router'];
// Only where the other repositories are checked out beside this one.
it.skipIf(!names.every((each) => existsSync(join(beside, each, 'docs'))))(
  'finds the right guide first among all of BrishStack, by keyboard',
  async () => {
    const sources = names.map((each) => ({
      from: join(beside, each, 'docs'),
      at: `/${each}`,
      edit: `https://x.y/${each}/edit/main/docs/:path`,
    }));
    const root = folder({ 'press.config.js': settings({ sources }) });
    await build(root);
    site = await serve(join(root, 'dist'), '/');
    const page = await browser.newPage();
    for (const [words, address, also] of [
      ['date picker', 'primitives/date-picker/', 'ui/date-picker/'],
      ['date field', 'primitives/date-field/', 'ui/date-field/'],
      ['unsaved work', 'router/moving/#unsaved-work'],
      ['pointed corner', 'ui/select/#good-to-know'],
      ['signal', 'js/signals/#a-signal-is-a-function', 'js/'],
      ['keyboard', 'js/recipes/#a-shortcut-on-the-keyboard', 'primitives/alert-dialog/#keyboard'],
      ['theme colour', 'ui/theming/#make-a-theme'],
      ['createRouter', 'router/routes/#options-of-createrouter'],
      ['close on escape', 'primitives/dialog/#close-on-escape-or-ask-first'],
      ['right to left', 'css/layout/#start-and-end-not-left-and-right', 'primitives/direction/'],
    ] as const) {
      await page.goto(site.url);
      await page.keyboard.press('/');
      await page.keyboard.type(words);
      await expect.poll(() => hits(page).count()).toBeGreaterThan(0);
      const best = await hits(page).evaluateAll((all) => all.slice(0, 3).map((el) => el.getAttribute('href')));
      if (also) expect(best, words).toContain(`/${also}`);
      await page.keyboard.press('Enter');
      await page.waitForURL(site.url + address);
    }
  },
);
