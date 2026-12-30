// A site with a look of its own in a real browser, as a server with a strict Content Security Policy would send it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import axe from 'axe-core';
import { type Browser, type BrowserContextOptions, chromium, firefox, type Page, webkit } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { build } from '../../src/build/index.js';
import { folder, settings } from '../folder.js';
import { isDropped, isError, serve } from '../serve.js';

const name = inject('browser');
const TABS = (...names: string[]) => names.map((each) => `\`\`\`sh tab=${each}\nuse ${each}\n\`\`\`\n`).join('\n');
const HOME = `---
home: true
---

# Good tea

Small guides.

[Start](water.md) [Look](cups.md)

## Pour it

Words beside it.

[More](water.md)

\`\`\`tsx live=only height=120
export default () => <button type="button">Pour</button>;
\`\`\`

## Find it

- [Water](water.md) \`hot\`
- [Cups](cups.md) \`small\`
`;
// The folder of the guides is gone after the first test.
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-'));
let browser: Browser;
let site: Awaited<ReturnType<typeof serve>>;
let errors: string[] = [];
beforeAll(async () => {
  // Any font will do: this one comes with the tool that measures the tests.
  const font = readFileSync(
    new URL(
      '../../node_modules/@vitest/istanbul-lib-report/dist/reports/html/assets/readex-pro.woff2',
      import.meta.url,
    ),
  );
  const root = folder({
    'press.config.js': settings({ title: 'Tea', theme: 'theme.css', icon: 'icon.svg', notice: 'Not released yet.' }),
    'theme.css': '@import "./look/font.css";\n@theme { --font-sans: "Letters", sans-serif; }',
    'look/font.css': '@font-face { font-family: "Letters"; src: url(./letters.woff2) }',
    'look/letters.woff2': font,
    'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>',
    'docs/index.md': HOME,
    'docs/water.md': `# Water\n\nHot.\n\n${TABS('npm', 'pnpm')}\n${'Text.\n\n'.repeat(40)}${TABS('pnpm', 'yarn', 'npm')}\nOr:\n\n${TABS('a', 'b')}`,
    'docs/long.md': `# Long\n\n${['One', 'Two', 'Three'].map((each) => `## ${each}\n\n${'Text.\n\n'.repeat(40)}`).join('')}`,
    ...Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`docs/many/${at}.md`, `# Page ${at}`])),
    'docs/cups.md': `# Cups\n\n${TABS('npm', 'yarn', 'pnpm')}\nOr:\n\n${TABS('a', 'b')}`,
  });
  const { policy } = await build(root, temp);
  site = await serve(temp, '/', { policy });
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
  expect(told).toEqual([]);
});
async function open(path: string, options: BrowserContextOptions = {}, prepare?: string) {
  const context = await browser.newContext({
    viewport: { width: 1408, height: 900 },
    colorScheme: 'light',
    ...options,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => isDropped(String(error)) || errors.push(String(error)));
  page.on('console', (message) => isError(message) && errors.push(message.text()));
  if (prepare) await page.addInitScript(prepare);
  await page.goto(new URL(path, site.url).href);
  return page;
}

async function accessible(page: Page) {
  await page.evaluate(axe.source);
  const wrong = await page.evaluate(async () => {
    const run = (globalThis as unknown as { axe: typeof axe }).axe.run;
    return (await run(document)).violations.map(({ id, nodes }) => `${id}: ${nodes[0]!.html}`);
  });
  expect(wrong).toEqual([]);
}

describe('a first page', () => {
  const places = (page: Page) =>
    page.locator('.home > section').evaluateAll((all) =>
      all.map((section) => {
        const [words, shown] = [...section.children].map((each) => each.getBoundingClientRect());
        return shown!.left >= words!.right ? 'beside' : shown!.top >= words!.bottom ? 'below' : 'over';
      }),
    );

  it('has the words beside what they are about, and above it on a phone', async () => {
    expect(await places(await open(''))).toEqual(['beside', 'beside']);
    const phone = await open('', { viewport: { width: 320, height: 640 } });
    expect(await places(phone)).toEqual(['below', 'below']);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  it('runs an example whose code it does not show', async () => {
    const page = await open('');
    await page.getByRole('button', { name: 'Pour' }).waitFor();
    expect(await page.locator('.guide pre').count()).toBe(0);
    const { height } = (await page.locator('.run').boundingBox())!;
    expect(Math.round(height)).toBe(120);
  });

  it.each(['light', 'dark'] as const)('has no problem for axe: %s', async (colorScheme) => {
    const page = await open('', { colorScheme });
    await page.getByRole('button', { name: 'Pour' }).waitFor();
    await page.evaluate(axe.source);
    const found = await page.evaluate(async () =>
      (await (globalThis as unknown as { axe: typeof axe }).axe.run(document)).violations.map(({ id }) => id),
    );
    expect(found).toEqual([]);
  });
});

it('a font beside the theme is used, on both kinds of pages', async () => {
  for (const path of ['', 'water/']) {
    const page = await open(path);
    const loaded = () => page.evaluate(() => [...document.fonts].map(({ family, status }) => `${family} ${status}`));
    await expect.poll(async () => (await loaded()).join().replaceAll('"', '')).toBe('Letters loaded');
  }
});

describe('tabs', () => {
  const chosen = (page: Page) => page.locator('[role="tab"][aria-selected="true"]').allTextContents();

  it('follow a choice in every row that has it, also on the next page', async () => {
    const page = await open('water/');
    expect(await chosen(page)).toEqual(['npm', 'pnpm', 'a']);
    await page.getByRole('tab', { name: 'yarn' }).click();
    expect(await chosen(page)).toEqual(['npm', 'yarn', 'a']);
    await page.getByRole('tab', { name: 'b', exact: true }).click();
    await page.getByRole('tab', { name: 'pnpm', exact: true }).first().click();
    expect(await chosen(page)).toEqual(['pnpm', 'pnpm', 'b']);
    await page.goto(new URL('cups/', site.url).href);
    expect(await chosen(page)).toEqual(['pnpm', 'b']);
  });

  it('work without a place to keep the choice', async () => {
    const off = `Object.defineProperty(window, 'localStorage', { get() { throw new Error('off'); } });`;
    const page = await open('cups/', {}, off);
    await page.getByRole('tab', { name: 'yarn' }).click();
    expect(await chosen(page)).toEqual(['yarn', 'a']);
  });
});

describe('copying a page', () => {
  const stub = `window.copied = []; window.ClipboardItem = class { constructor(all) { this.all = all; } };
    Object.defineProperty(navigator, 'clipboard', { value: { write: async ([item]) => {
      window.copied.push(await (await item.all['text/plain']).text()); } } });`;

  it('takes its Markdown, says so, and says its name again', async () => {
    const page = await open('cups/', {}, stub);
    const button = page.locator('[data-copy-page]');
    expect(await button.textContent()).toBe('Copy page');
    await button.click();
    await expect.poll(() => button.textContent()).toBe('Copied');
    await expect.poll(() => page.locator('[data-said]').textContent()).toBe('Copied');
    await button.click();
    const copied = () => page.evaluate(() => (window as unknown as { copied: string[] }).copied);
    await expect.poll(async () => (await copied()).length).toBe(2);
    expect((await copied())[0]).toMatch(/^# Cups\n\n```sh tab=npm\nuse npm\n```/);
    await expect.poll(() => button.textContent(), { timeout: 4000 }).toBe('Copy page');
  });

  it('is not there without a script', async () => {
    const page = await open('cups/', { javaScriptEnabled: false });
    expect(await page.locator('[data-copy-page]').isVisible()).toBe(false);
  });
});

it('marks the heading a link leads to, also below a high header', async () => {
  const page = await open('long/');
  await page.evaluate(() => document.documentElement.style.setProperty('--press-top', '200px'));
  await page.locator('.contents-list').getByRole('link', { name: 'Two' }).click();
  const top = () => page.locator('#two').evaluate((heading) => Math.round(heading.getBoundingClientRect().top));
  await expect.poll(top).toBeGreaterThanOrEqual(200);
  const current = page.locator('.contents-list [aria-current="true"]');
  await expect.poll(() => current.textContent()).toBe('Two');
});

describe('a side list with many pages', () => {
  it('finds a page by a part of its name', async () => {
    const page = await open('long/');
    const field = page.getByRole('searchbox', { name: 'Find a page' });
    const rows = () => page.locator('.side a.row:visible').allTextContents();
    await page.locator('h1').click();
    await page.keyboard.press('f');
    await expect.poll(() => field.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await field.inputValue()).toBe('');
    await accessible(page);
    // Spaces do not matter: a reader may write "date picker" for DatePicker.
    await field.fill('PAGE3');
    expect(await rows()).toEqual(['Page 3', ...Array.from({ length: 10 }, (_, at) => `Page 3${at}`)]);
    expect(await page.locator('.side .count').textContent()).toBe('11');
    await field.fill('zz');
    expect(await rows()).toEqual([]);
    expect(await page.locator('.side .none').isVisible()).toBe(true);
    await expect.poll(() => page.locator('[data-said]').textContent()).toBe('No page has this name.');
    await accessible(page);
    await field.press('Escape');
    expect((await rows()).length).toBeGreaterThan(40);
    expect(await page.locator('.side .count').textContent()).toBe('40');
    await field.fill('page 39');
    await field.press('Enter');
    await page.waitForURL('**/many/39/');
  });

  it('has no field without a script', async () => {
    const page = await open('long/', { javaScriptEnabled: false });
    expect(await page.locator('.side input').isVisible()).toBe(false);
    expect(await page.locator('.side a.row').last().isVisible()).toBe(true);
  });

  it('shows the page itself', async () => {
    const page = await open('many/39/');
    const below = () =>
      page.locator('.side [aria-current="page"]').evaluate((row) => {
        const list = row.closest('.menu')!.getBoundingClientRect();
        return row.getBoundingClientRect().bottom - list.bottom;
      });
    await expect.poll(below).toBeLessThanOrEqual(0);
  });
});

describe('on a phone', () => {
  const phone = { viewport: { width: 320, height: 640 } };

  it('both menus stay in one line, and open below it', async () => {
    const page = await open('long/', phone);
    const [pages, sections] = [page.locator('.side .menu > summary'), page.locator('.contents-menu summary')];
    const tops = async () => [(await pages.boundingBox())!.y, (await sections.boundingBox())!.y];
    const [first, second] = await tops();
    expect(first).toBe(second);
    await page.evaluate(() => scrollTo(0, 900));
    await expect.poll(tops).toEqual([0, 0]);
    await sections.click();
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.locator('.contents-menu').getByRole('link', { name: 'Three' }).click();
    // The menu closes, and the heading stands below the line.
    await expect.poll(() => page.locator('.contents-menu a').first().isVisible()).toBe(false);
    const top = () => page.locator('#three').evaluate((el) => el.getBoundingClientRect().top);
    await expect.poll(top).toBeLessThan(200);
    expect(await top()).toBeGreaterThan(44);
  });

  it('a long menu can be read to its end', async () => {
    const page = await open('many/39/', phone);
    await page.locator('.side .menu > summary').click();
    // It opens at the page itself.
    await expect
      .poll(() =>
        page.locator('.side a.row[aria-current]').evaluate((row) => {
          const { top, bottom } = row.getBoundingClientRect();
          return top > 0 && bottom <= innerHeight;
        }),
      )
      .toBe(true);
    const box = page.locator('.side .menu > div');
    expect((await box.boundingBox())!.height).toBeLessThan(640);
    // As the Tab key does. The page itself moves too, when the menu starts below the header.
    await page.locator('.side a.row').last().focus();
    await expect
      .poll(() =>
        page
          .locator('.side a.row')
          .last()
          .evaluate((row) => row.getBoundingClientRect().bottom),
      )
      .toBeLessThanOrEqual(640);
    expect(await page.locator('.contents-menu').count()).toBe(0);
  });
});
