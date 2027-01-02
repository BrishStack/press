// Live examples in a real browser, as a server with a strict Content Security Policy would send them.
import { join } from 'node:path';
import axe from 'axe-core';
import { type Browser, type BrowserContextOptions, chromium, firefox, type Page, webkit } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { build } from '../../src/build/index.js';
import { folder, settings } from '../folder.js';
import { isDropped, isError, serve } from '../serve.js';

const name = inject('browser');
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

const fence = (code: string, info = 'tsx live') => `\`\`\`${info}\n${code}\n\`\`\`\n`;
const LONG = 'Below.\n\n'.repeat(80);
const LONG_LINE = 'install '.repeat(20);
const BUTTON = `import { signal } from '@brishstack/js';
import { Button } from '@brishstack/ui/button';

const [cups, setCups] = signal(0);
export default () => <Button onClick={() => setCups(cups() + 1)}>{cups()} cups</Button>;`;
const SELECT = `import { Select } from '@brishstack/ui/select';

export default () => (
  <Select.Root>
    <Select.Trigger aria-label="Roast" placeholder="Choose" class="w-60" />
    <Select.Content>
      <Select.Item value="light">Light</Select.Item>
      <Select.Item value="dark">Dark</Select.Item>
    </Select.Content>
  </Select.Root>
);`;

/** Builds a site of these files, and opens its first page. */
async function open(
  files: Record<string, string>,
  options: BrowserContextOptions = {},
  prepare?: (page: Page) => Promise<unknown>,
) {
  const root = folder({ 'press.config.js': settings({ base: '/tea/' }), ...files });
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
  await page.goto(site.url);
  return page;
}
const box = (page: Page, at = 1) => page.getByRole('group', { name: `Example ${at}`, exact: true });

async function accessible(page: Page, where: string, rules = {}) {
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async (rules) => {
    // Colours that change slowly are hard to read half way.
    const changes = document.getAnimations().filter((each) => each instanceof CSSTransition);
    await Promise.allSettled(changes.map(({ finished }) => finished));
    const run = (globalThis as unknown as { axe: typeof axe }).axe.run;
    return (await run(document, { rules })).violations.map(
      ({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(' ')}`,
    );
  }, rules);
  expect(violations, where).toEqual([]);
}

describe('a live example', () => {
  it('starts when it is near the screen, in a place kept free', async () => {
    const asked: string[] = [];
    const page = await open(
      { 'docs/index.md': `# A\n\n${LONG}${fence(BUTTON)}\n## After\n\n${LONG}` },
      {},
      async (page) => {
        page.on('request', (request) => asked.push(new URL(request.url()).pathname));
      },
    );
    await page.waitForLoadState('networkidle');
    expect(asked.filter((path) => path.includes('/live/'))).toEqual([]);
    expect(await box(page).evaluate((el) => el.childElementCount)).toBe(0);
    const place = () => page.evaluate(() => document.querySelector('h2')!.getBoundingClientRect().top + scrollY);
    const before = await place();
    expect(await box(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(206);
    await box(page).scrollIntoViewIfNeeded();
    await box(page).getByRole('button', { name: '0 cups' }).waitFor();
    expect(await place()).toBe(before);
    expect(asked.filter((path) => path.includes('/live/')).length).toBeGreaterThan(0);
    // Nothing from elsewhere: the policy would have told it too.
    expect(asked.every((path) => path.startsWith('/tea/'))).toBe(true);
  });

  it('hears that the policy blocks a style attribute, but not one that the example works out', async () => {
    const page = await open({
      'docs/index.md': `# A\n\n${fence('export default () => <p style="color:red">Red</p>;')}\n${fence('const color = "red";\nexport default () => <p style={{ color }}>Red</p>;')}`,
    });
    const colour = (at: number) =>
      box(page, at)
        .getByText('Red')
        .evaluate((el) => getComputedStyle(el).color);
    // The others say that they blocked it, and show it all the same.
    if (name === 'firefox') expect(await colour(1)).not.toBe('rgb(255, 0, 0)');
    else await colour(1);
    expect(errors).toHaveLength(1);
    expect(await colour(2)).toBe('rgb(255, 0, 0)');
    expect(errors).toEqual([expect.stringMatching(/style/)]);
    errors = [];
  });

  it('is used with the keyboard, before its code', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n[before](#a)\n\n${fence(BUTTON)}` });
    const button = box(page).getByRole('button');
    await button.waitFor();
    await page.getByRole('link', { name: 'before' }).focus();
    const tab = name === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(tab);
    await expect.poll(() => button.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await box(page).getByRole('button', { name: '2 cups' }).waitFor();
    await page.keyboard.press(tab);
    expect(await page.evaluate(() => document.activeElement!.getAttribute('aria-label'))).toBe('Copy: tsx');
  });

  it('shows its error in its own box, at the start or later, and the others go on', async () => {
    const page = await open({
      'docs/index.md': `# A\n\n${[
        "throw new Error('no water');\nexport default () => <p>Tea</p>;",
        "export default () => { throw new Error('no <b>leaves</b>'); };",
        `import { signal } from '@brishstack/js';\nconst [cup, setCup] = signal({ size: 1 });\nexport default () => <button type="button" onClick={() => setCup(undefined!)}>Size {cup().size}</button>;`,
        BUTTON,
      ]
        .map((code) => fence(code))
        .join('\n')}`,
    });
    const alert = (at: number) => box(page, at).getByRole('alert');
    await box(page, 1).scrollIntoViewIfNeeded();
    expect(await alert(1).textContent()).toBe('This example does not work. Error: no water');
    expect(await alert(2).textContent()).toBe('This example does not work. Error: no <b>leaves</b>');
    await box(page, 3).getByRole('button', { name: 'Size 1' }).click();
    expect(await alert(3).textContent()).toContain('This example does not work. TypeError: ');
    expect(await box(page, 3).getByRole('button').count()).toBe(0);
    await box(page, 4).getByRole('button', { name: '0 cups' }).click();
    await box(page, 4).getByRole('button', { name: '1 cups' }).waitFor();
    // Who writes the example finds it in the console.
    expect(errors).toHaveLength(3);
    errors = [];
    await accessible(page, 'with errors');
  });

  it('has ids of its own, so that a label belongs to one field, and stops as a whole', async () => {
    const field = (label: string) => `import { onCleanup } from '@brishstack/js';
import { FormField } from '@brishstack/ui/form-field';

export default () => {
  onCleanup(() => document.body.append('${label} stopped. '));
  return <FormField label="${label}" />;
};`;
    const page = await open({ 'docs/index.md': `# Tea\n\n${fence(field('Name'))}\n${fence(field('Street'))}` });
    for (const name of ['Name', 'Street']) await page.getByRole('textbox', { name, exact: true }).waitFor();
    const ids = await page.locator('[data-live] [id]').evaluateAll((all) => all.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
    await page.evaluate(() => {
      for (const { dispose } of (globalThis as unknown as { __pressNav: { dispose?: () => void }[] }).__pressNav)
        dispose?.();
    });
    // In the order in which their scripts came.
    await page.getByText(/Name stopped\. Street stopped\. |Street stopped\. Name stopped\. /).waitFor();
  });

  it('says so when its script does not come', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(BUTTON)}` }, {}, (page) =>
      page.route('**/assets/live/example-*', (route) => route.abort()),
    );
    await box(page).getByRole('alert').waitFor();
    expect(await box(page).getByRole('alert').textContent()).toContain('This example does not work.');
    errors = [];
  });

  it.each(['light', 'dark'] as const)('is accessible and has its own look when it is %s', async (colorScheme) => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(SELECT)}` }, { colorScheme });
    const trigger = box(page).getByRole('combobox', { name: 'Roast' });
    await trigger.waitFor();
    await accessible(page, 'closed');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const option = page.getByRole('option', { name: 'Dark' });
    await option.waitFor();
    // Not while it fades in, which starts a frame later in a slow browser.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect
      .poll(() => page.evaluate(() => document.getAnimations().filter((each) => each.playState === 'running').length))
      .toBe(0);
    // A popup stands at the end of the page, in no part of it.
    await accessible(page, 'open', { region: { enabled: false } });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect.poll(() => trigger.textContent()).toMatch(/Light|Dark/);
    const dark = await trigger.evaluate((el) => getComputedStyle(el).colorScheme);
    expect(dark).toBe(colorScheme);
  });

  it('has none of the styles of the guide around it', async () => {
    const page = await open({
      'docs/index.md': `# A\n\n${fence('export default () => <div><h2>Two</h2><ul><li>One</li></ul><a href="#x">Go</a><p class="p">Text</p></div>;')}`,
    });
    const look = (what: string) =>
      box(page)
        .locator(what)
        .evaluate((el) => {
          const { fontSize, marginTop, listStyleType, textDecorationLine } = getComputedStyle(el);
          return { fontSize, marginTop, listStyleType, textDecorationLine };
        });
    await box(page).locator('h2').waitFor();
    expect(await look('h2')).toMatchObject({ fontSize: await look('p').then((p) => p.fontSize), marginTop: '0px' });
    expect(await look('ul')).toMatchObject({ listStyleType: 'none', marginTop: '0px' });
    expect(await look('a')).toMatchObject({ textDecorationLine: 'none' });
  });

  it('works behind a row of tabs, and in another language', async () => {
    const page = await open({
      'press.config.js': settings({ base: '/tea/', languages: { bn: { name: 'বাংলা' } } }),
      'docs/index.md': `# ক\n\n${fence('const a = 1;', 'ts tab=One')}\n${fence(BUTTON, 'tsx tab=Two live')}`,
    });
    expect(await page.locator('[data-live]').isVisible()).toBe(false);
    expect(await page.locator('[data-live]').evaluate((el) => el.childElementCount)).toBe(0);
    await page.getByRole('tab', { name: 'Two' }).click();
    await page.locator('[data-live]').getByRole('button', { name: '0 cups' }).click();
    await page.locator('[data-live]').getByRole('button', { name: '1 cups' }).waitFor();
    expect(await page.locator('[data-live]').getAttribute('aria-label')).toMatch(/^উদাহরণ /);
    await accessible(page, 'in tabs');
  });

  it('changes nothing of the guide around it: a wide table and a row of tabs', async () => {
    const wide = Array.from({ length: 12 }, (_, at) => `a${'longword'.repeat(2)}${at}`);
    const guide = `# A\n\n| ${wide.join(' | ')} |\n|${' --- |'.repeat(12)}\n| ${wide.join(' | ')} |\n\n${fence(`npm ${LONG_LINE}`, 'sh tab=npm')}\n${fence('pnpm', 'sh tab=pnpm')}`;
    const page = await open(
      { 'docs/index.md': guide, 'docs/live.md': `${guide}\n${fence(BUTTON)}` },
      { viewport: { width: 360, height: 640 } },
    );
    const looks = () =>
      page.evaluate(() => {
        const table = document.querySelector('.guide table')!.parentElement!;
        const list = document.querySelector('.guide [role="tablist"]')!;
        return [
          table,
          list.parentElement!,
          list,
          ...list.children,
          ...list.parentElement!.querySelectorAll('.code, pre'),
        ].map((el) => {
          el.scrollLeft = 50;
          const { x, y, width, height } = el.getBoundingClientRect();
          const { display, borderBottom, gap, overflowX } = getComputedStyle(el);
          return {
            x,
            y,
            width,
            height,
            display,
            borderBottom,
            gap,
            overflowX,
            scrolled: el.scrollLeft,
            tab: el.getAttribute('tabindex'),
          };
        });
      });
    // The box of the hidden tab is a stop for the Tab key until the script has measured it.
    await expect.poll(async () => (await looks()).at(-1)!.tab).toBe(null);
    const plain = await looks();
    expect(plain[0]).toMatchObject({ scrolled: 50, tab: '0' });
    await page.goto(`${site!.url}live/`);
    await box(page).getByRole('button').waitFor();
    await expect.poll(looks).toEqual(plain);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });

  it('fits a narrow screen', async () => {
    const wide = 'export default () => <div class="w-full overflow-x-auto"><div class="w-200">Wide</div></div>;';
    const page = await open(
      { 'docs/index.md': `# A\n\n${fence(SELECT)}\n${fence(wide)}` },
      { viewport: { width: 320, height: 640 } },
    );
    await box(page).getByRole('combobox').waitFor();
    await box(page, 2).scrollIntoViewIfNeeded();
    await box(page, 2).getByText('Wide').waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

describe('an example that does not run', () => {
  it('shows only its code with JavaScript off', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(BUTTON)}` }, { javaScriptEnabled: false });
    expect(await page.locator('pre').isVisible()).toBe(true);
    expect(await page.locator('.run').isVisible()).toBe(false);
  });

  it('shows only its code when the script of the page does not come', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(BUTTON)}` }, {}, (page) =>
      page.route('**/assets/live.js*', (route) => route.abort()),
    );
    await expect.poll(() => page.locator('.run').isVisible()).toBe(false);
    errors = [];
  });

  it('leaves no empty box in print', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(BUTTON)}\n${LONG}${fence(BUTTON)}` });
    await box(page).getByRole('button').waitFor();
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('.run').first().isVisible()).toBe(true);
    expect(await page.locator('.run').last().isVisible()).toBe(false);
    expect(await page.locator('pre').last().isVisible()).toBe(true);
  });
});

describe('an example in a frame', () => {
  const FRAME = 'export default () => <h1 class="text-2xl">Own page</h1>;';

  it('has a name and the theme of the page, also when that changes', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(FRAME, 'tsx live=frame height=240')}` });
    const inner = page.frameLocator('iframe[title="Example 1"]');
    await inner.getByRole('heading', { name: 'Own page' }).waitFor();
    expect(await page.locator('.run').evaluate((el) => el.getBoundingClientRect().height)).toBe(240);
    const scheme = () => inner.locator('body').evaluate((el) => getComputedStyle(el).colorScheme);
    const outer = () => page.evaluate(() => getComputedStyle(document.body).colorScheme);
    expect(await scheme()).toBe('light');
    const button = page.getByRole('button', { name: /^Theme/ });
    for (let at = 0; at < 3; at++) {
      await button.click();
      await expect.poll(scheme).toBe(await outer());
    }
    await accessible(page, 'with a frame');
  });

  it('is as wide as the device that the reader chooses', async () => {
    const WIDE =
      'export default () => <p><span class="md:hidden">Narrow</span><span class="max-md:hidden">Wide</span></p>;';
    const page = await open({ 'docs/index.md': `# A\n\n${fence(WIDE, 'tsx live=frame height=300')}` });
    const inner = page.frameLocator('iframe');
    const device = page.getByRole('combobox', { name: 'Device' });
    const choose = async (name: string) => {
      await device.click();
      await page.getByRole('option', { name }).click();
    };
    const width = () => inner.locator('html').evaluate((el) => el.clientWidth);
    const fits = () =>
      page.locator('.screen').evaluate((el) => {
        const [out, own] = [el, el.firstElementChild!].map((each) => each.getBoundingClientRect());
        return own!.width <= out!.width + 1 && own!.left >= out!.left - 1 && Math.abs(own!.height - out!.height) < 1;
      });
    await choose('Phone, 390 px');
    await inner.getByText('Narrow').waitFor();
    expect(await width()).toBe(390);
    await choose('Laptop, 1024 px');
    await inner.getByText('Wide').waitFor();
    expect(await width()).toBe(1024);
    expect(await fits()).toBe(true);
    // What was chosen stays when the window changes.
    await page.setViewportSize({ width: 375, height: 700 });
    await expect.poll(fits).toBe(true);
    expect(await device.textContent()).toBe('Laptop, 1024 px');
    await page.reload();
    await expect.poll(() => device.textContent()).toBe('Phone, 390 px');
    await expect.poll(fits).toBe(true);
    await accessible(page, 'with the choice of a device');
  });

  it('follows the theme also when nothing can be saved', async () => {
    const page = await open({ 'docs/index.md': `# A\n\n${fence(FRAME, 'tsx live=frame')}` }, {}, (page) =>
      page.addInitScript(() =>
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new Error('off');
          },
        }),
      ),
    );
    const inner = page.frameLocator('iframe');
    await inner.getByRole('heading').waitFor();
    const theme = () => inner.locator('html').getAttribute('data-theme');
    const button = page.getByRole('button', { name: /^Theme/ });
    await button.click();
    await expect.poll(theme).toBe(await page.locator('html').getAttribute('data-theme'));
    await button.click();
    await expect.poll(theme).toBe(await page.locator('html').getAttribute('data-theme'));
  });

  it('shows its error inside', async () => {
    const page = await open({
      'docs/index.md': `# A\n\n${fence("export default () => { throw new Error('no cup'); };", 'tsx live=frame')}`,
    });
    expect(await page.frameLocator('iframe').getByRole('alert').textContent()).toBe(
      'This example does not work. Error: no cup',
    );
    errors = [];
  });
});
