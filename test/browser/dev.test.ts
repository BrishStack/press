// `bspress dev` in a real browser: what someone sees who saves a guide.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import axe from 'axe-core';
import { type Browser, chromium, firefox, type Page, webkit } from 'playwright';
import { afterAll, afterEach, beforeAll, beforeEach, expect, inject, it } from 'vitest';
import { dev, type Served } from '../../src/dev/index.js';
import { folder, settings } from '../folder.js';

let browser: Browser;
beforeAll(async () => {
  browser = await { chromium, firefox, webkit }[inject('browser')].launch();
});
afterAll(() => browser?.close());

const long = (text: string) =>
  `# A\n\n${Array.from({ length: 80 }, (_, at) => `Line ${at}.\n`).join('\n')}\n## Here\n\n${text}\n\n${'Below.\n\n'.repeat(40)}`;
let root: string;
let server: Served;
let page: Page;
beforeEach(async () => {
  root = folder({
    'docs/index.md': '# First\n\n[a](a.md#here)',
    'docs/a.md': long('Old text.'),
    'press.config.js': settings({ base: '/tea' }),
  });
  // Not `localhost`: another program may have the same port on its other address.
  server = await dev(root, { port: 0, host: '127.0.0.1', print: () => {}, error: () => {} });
  page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
});
afterEach(async () => {
  await page.close();
  await server.close();
});
const write = (name: string, text: string) => writeFileSync(join(root, name), text);
const open = (path: string) => page.goto(new URL(path, server.urls[0]).href);
const place = () => page.evaluate(() => Math.round(scrollY));
const heading = (text: string) => page.locator('h1', { hasText: text }).waitFor();

it('shows a changed guide at the same scroll place', async () => {
  await open('a/');
  await page.evaluate(() => scrollTo(0, 1700));
  write('docs/a.md', long('New text.'));
  await page.getByText('New text.').waitFor();
  await expect.poll(place).toBe(1700);
  // From a link to a section too, also after the reader went on from there.
  // WebKit goes to the section in the address at some time after the page has loaded: a reload starts without it.
  await page.addInitScript(() => Object.assign(window, { cameWith: location.hash }));
  await open('');
  await open('a/#here');
  await expect.poll(place).toBeGreaterThan(1700);
  await page.evaluate(() => scrollTo(0, 900));
  write('docs/a.md', long('Newer text.'));
  await page.getByText('Newer text.').waitFor();
  await page.waitForURL(/#here$/);
  expect(await page.evaluate(() => (window as unknown as { cameWith: string }).cameWith)).toBe('');
  await expect.poll(place).toBe(900);
});

it('goes to the section of a link, also after a reload that never came', async () => {
  await open('a/');
  // The reader left the page between the message of a change and the reload.
  await page.evaluate(() => sessionStorage.setItem(`press-place ${location.pathname}`, '300'));
  await open('');
  await open('a/#here');
  await expect.poll(place).toBeGreaterThan(1700);
});

it('finds what was just saved', async () => {
  await open('');
  const search = async (words: string) => {
    await page.keyboard.press('/');
    await page.keyboard.type(words);
    return expect.poll(() => page.locator('.hit mark').allTextContents());
  };
  await (await search('old text')).toEqual(['Old text']);
  write('docs/index.md', '# First\n\nPeppermint.');
  await page.getByText('Peppermint.').waitFor();
  await (await search('pepper')).toEqual(['Pepper']);
});

it('keeps the place while a guide is short for a moment', async () => {
  await open('a/');
  await page.evaluate(() => scrollTo(0, 1700));
  write('docs/a.md', '# Short\n\n## Here');
  await heading('Short');
  write('docs/a.md', long('Whole again.'));
  await page.getByText('Whole again.').waitFor();
  await expect.poll(place).toBe(1700);
});

it('shows a problem on the page, and comes back to the same place', async () => {
  await open('a/');
  await page.evaluate(() => scrollTo(0, 1700));
  write('docs/index.md', '# First\n\n[a](a.md#<b>nope)');
  await heading('The site cannot be shown');
  expect(await page.getByRole('alert').textContent()).toBe(
    '@brishstack/press: 1 problem\n  docs/index.md:3 there is no section "#<b>nope" in docs/a.md',
  );
  await page.evaluate(axe.source);
  const violations = await page.evaluate(
    async () => (await (globalThis as unknown as { axe: typeof axe }).axe.run()).violations,
  );
  expect(violations).toEqual([]);
  // Another mistake in place of the first.
  write('press.config.js', settings({ base: 'tea' }));
  await page.getByText('"base" must start with "/"').waitFor();
  write('press.config.js', settings({ base: '/tea', title: 'Shop' }));
  await page.getByText('there is no section').waitFor();
  write('docs/index.md', '# First');
  await expect.poll(() => page.title()).toBe('A · Shop');
  await expect.poll(place).toBe(1700);
});

it('shows a new guide where there was none, and in the list of others', async () => {
  await open('b/');
  await heading('Page not found');
  write('docs/b.md', '# Bee');
  await heading('Bee');
  await open('a/');
  write('docs/b.md', '# Bear');
  await page.locator('.side a', { hasText: 'Bear' }).waitFor({ state: 'attached' });
});

it('does not miss a change that came before the page listened', async () => {
  let changed: Promise<unknown> | undefined;
  await page.route('**/@vite/client', async (route) => {
    changed ??= (async () => {
      write('docs/a.md', long('Newer text.'));
      await expect.poll(async () => (await fetch(new URL('a/', server.urls[0]))).text()).toContain('Newer text.');
    })();
    await changed;
    await route.continue();
  });
  await open('a/');
  await page.getByText('Newer text.').waitFor();
});

it('shows a changed live example, and a changed file that it uses', async () => {
  const live = (text: string) =>
    `# Cups\n\n\`\`\`tsx live\nimport { size } from './size.js';\nexport default () => <p>${text} {size}</p>;\n\`\`\`\n`;
  write('docs/size.ts', "export const size = 'small';");
  write('docs/a.md', live('One'));
  write('docs/index.md', '# First');
  await expect.poll(async () => (await fetch(new URL('a/', server.urls[0]))).status).toBe(200);
  await open('a/');
  const box = page.getByRole('group', { name: 'Example 1' });
  await box.getByText('One small').waitFor();
  write('docs/a.md', live('Two'));
  await box.getByText('Two small').waitFor();
  write('docs/size.ts', "export const size = 'large';");
  await box.getByText('Two large').waitFor();
  write('docs/a.md', live('Three').replace('</p>', ''));
  await heading('The site cannot be shown');
  expect(await page.getByRole('alert').textContent()).toContain('docs/a.md:5 ');
  write('docs/a.md', live('Three'));
  await box.getByText('Three large').waitFor();
});
