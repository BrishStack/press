// What a site with a look of its own needs: fonts, an icon, a line at the top, a footer, sections, one list from two folders.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { build, createDrawing } from '../src/build/index.js';
import { readConfig } from '../src/config/index.js';
import type { Config } from '../src/index.js';
import { folder, png, settings } from './folder.js';

vi.setConfig({ testTimeout: 60_000 });

async function make(files: Record<string, string | Uint8Array>, config: Config | string = {}) {
  const root = folder({ 'press.config.js': typeof config === 'string' ? config : settings(config), ...files });
  await build(root);
  return {
    root,
    read: (path: string) => readFileSync(join(root, 'dist', path), 'utf8'),
    assets: readdirSync(join(root, 'dist/assets')),
  };
}
/** On most disks of Macs and Windows `X` finds the file `x`; on those of Linux it is no file. */
const anyCase = existsSync(fileURLToPath(import.meta.url).toUpperCase());
const nameOf = (name: string, content: string | Uint8Array, end: string) =>
  `${name}-${createHash('sha256').update(content).digest('hex').slice(0, 10)}.${end}`;

describe('a theme in several files', () => {
  const theme = '@import "./look/more.css";\n@font-face { font-family: X; src: url(./x.woff2) }\n.a { color: red }';

  it('brings its fonts, and those of the files it imports, once each', async () => {
    const more = `@font-face { font-family: Y; src: url("../x.woff2"), url('y 1.woff2#z') }\n.b { color: blue }`;
    const files = {
      'docs/a.md': '',
      'theme.css': theme,
      'look/more.css': more,
      'x.woff2': 'xx',
      'look/y 1.woff2': 'yy',
    };
    const { read, assets } = await make(files, { theme: './theme.css' });
    const [x, y] = [nameOf('x', 'xx', 'woff2'), nameOf('y-1', 'yy', 'woff2')];
    const css = read('assets/press.css');
    expect(css.split(`url("${x}")`)).toHaveLength(3);
    expect(css).toContain(`url("${y}#z")`);
    expect(css.indexOf('.b {')).toBeLessThan(css.indexOf('.a {'));
    expect(css).not.toContain('@import');
    expect(assets.filter((name) => name.endsWith('.woff2'))).toEqual([x, y].sort());
    expect(read(`assets/${x}`)).toBe('xx');
  });

  it('hears of every file of it, to look at them again', async () => {
    const root = folder({
      ...{ 'press.config.js': settings({ theme: 'theme.css' }), 'docs/a.md': '', 'theme.css': theme },
      ...{ 'look/more.css': '.b { color: blue }', 'x.woff2': 'xx' },
    });
    const heard = new Set<string>();
    const draw = await createDrawing(await readConfig(root), join(root, 'dist'), {
      onOutside: (file) => heard.add(file),
    });
    await draw();
    expect([...heard].sort()).toEqual(['look/more.css', 'theme.css', 'x.woff2'].map((name) => join(root, name)));
    writeFileSync(join(root, 'look/more.css'), '.b { color: green }');
    const { files } = await draw();
    expect(files.get('assets/press.css')).toMatchObject({ text: expect.stringContaining('color: green') });
  });

  it('hears of a file that is not there yet', async () => {
    const root = folder({
      ...{ 'press.config.js': settings({ theme: 'theme.css' }), 'docs/a.md': '' },
      'theme.css': '@import "./no.css";\na { background: url("no.png") }',
    });
    const heard = new Set<string>();
    const draw = await createDrawing(await readConfig(root), join(root, 'dist'), {
      onOutside: (file) => heard.add(file),
    });
    await expect(draw()).rejects.toThrow('there is no such file');
    expect([...heard].sort()).toEqual(['no.css', 'no.png', 'theme.css'].map((name) => join(root, name)));
  });

  it.each([
    ['@import "./no.css";', 'theme.css names "./no.css", but there is no such file'],
    ['a { background: url(./no.png) }', 'theme.css names "./no.png", but there is no such file'],
    [
      'a { background: url(./X.woff2) }',
      `theme.css names "./X.woff2", but ${anyCase ? 'the file is "x.woff2"' : 'there is no such file'}`,
    ],
    ['@import "./more.css" screen;', 'theme.css cannot import "./more.css" with "screen"'],
    ['@import "./round.css";', 'theme.css imports itself by way of round.css'],
    ['@import "http://x.y/a.css";', 'theme.css cannot import "http://x.y/a.css"'],
  ])('refuses %s', async (css, message) => {
    const files = {
      'more.css': '',
      'round.css': '@import "./theme.css";',
      'x.woff2': '',
      'docs/a.md': '',
      'theme.css': css,
    };
    await expect(make(files, { theme: 'theme.css' })).rejects.toThrow(message);
  });
});

describe('the icon of the site', () => {
  it.each([
    ['icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'svg', 'image/svg+xml'],
    ['icon.png', png(32, 32), 'png', 'image/png'],
  ])('%s is on every page', async (icon, content, end, type) => {
    const { read, assets } = await make({ 'docs/index.md': '# A', [icon]: content }, { icon, base: '/x' });
    const name = nameOf('icon', content, end);
    expect(assets).toContain(name);
    for (const page of ['index.html', '404.html'])
      expect(read(page)).toContain(`<link rel="icon" href="/x/assets/${name}" type="${type}">`);
  });

  it.each([
    ['icon.jpg', '"icon" must be an SVG or PNG file'],
    ['no.svg', '"icon": there is no file "no.svg"'],
    ['Icon.svg', anyCase ? '"icon": "Icon.svg" is named "icon.svg"' : '"icon": there is no file "Icon.svg"'],
  ])('refuses %s', async (icon, message) => {
    const files = { 'docs/index.md': '# A', 'icon.svg': '<svg/>', 'icon.jpg': '' };
    await expect(make(files, { icon })).rejects.toThrow(message);
  });
});

describe('a script of the site', () => {
  it('is on every page, by a name that follows its text, and is looked at again', async () => {
    const files = { 'docs/index.md': '# A', 'own.js': 'document.title;' };
    const { root, read, assets } = await make(files, { script: './own.js', base: '/x' });
    const name = nameOf('site', 'document.title;', 'js');
    expect(read(`assets/${name}`)).toBe('document.title;');
    expect(assets).toContain(name);
    for (const page of ['index.html', '404.html'])
      expect(read(page)).toContain(`<script type="module" src="/x/assets/${name}"></script>`);
    expect((await readConfig(root)).files).toContain(join(root, 'own.js'));
  });

  it.each([
    ['own.ts', '"script" must be a JavaScript file, with a name that ends in ".js"'],
    ['no.js', '"script": there is no file "no.js"'],
  ])('refuses %s', async (script, message) => {
    await expect(make({ 'docs/index.md': '# A', 'own.ts': '' }, { script })).rejects.toThrow(message);
  });
});

describe('around the page', () => {
  it('a line stands above the header, in the language of the page', async () => {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
    const files = { 'docs/index.md': '# A', 'docs/bn/index.md': '# ক' };
    const { read } = await make(files, { languages, notice: { en: 'Not <out> yet', bn: 'এখনো নয়' } });
    expect(read('index.html')).toMatch(/<header[^>]*>\s*<p class="press-notice">Not &lt;out&gt; yet<\/p>/);
    expect(read('bn/index.html')).toContain('>এখনো নয়</p>');
    expect((await make(files)).read('index.html')).not.toContain('press-notice');
  });

  it('a footer comes after the text, and the buttons of the header can stand in another', async () => {
    const config = `import { html } from '@brishstack/web/html';
      import { ssrRaw } from '@brishstack/web/server';
      export default { notice: 'Soon', parts: {
        Header: (view) => html\`<header class="own">\${view.notice}\${ssrRaw('<svg id="logo"></svg>')}\${view.parts.SearchButton(view)}\${view.parts.ThemeButton(view)}\${view.parts.Languages(view)}</header>\`,
        Footer: () => html\`<footer>Made with tea</footer>\`,
        ThemeButton: () => html\`<i>mine</i>\`,
      } };`;
    const root = folder({ 'docs/index.md': '# A', 'press.config.js': config });
    symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(root, 'node_modules'));
    await build(root);
    const read = (path: string) => readFileSync(join(root, 'dist', path), 'utf8');
    const page = read('index.html');
    expect(page.indexOf('<footer>Made with tea</footer>')).toBeGreaterThan(page.indexOf('</main>'));
    expect(page).toMatch(
      /<header class="own">Soon<svg id="logo"><\/svg><button[^>]* data-search-button[\s\S]*<i>mine<\/i>/,
    );
    expect(read('404.html')).toContain('<footer>');
  });
});

describe('one list from two folders', () => {
  const files = {
    ...{ 'site/index.md': '# Home', 'more/examples.md': '# Examples', 'more/classes.md': '# Classes' },
    ...{ 'pkg/docs/index.md': '# Start\n\n[E](/docs/examples)', 'pkg/docs/safety.md': '# Safety' },
  };
  const sources = [
    { from: 'site', at: '/' },
    { from: 'more', at: '/docs/' },
    { from: 'pkg/docs', at: '/docs', edit: 'https://github.com/me/pkg/edit/main/docs/:path' },
  ];
  const texts = (html: string) => [...html.matchAll(/<a class="row"[^>]*>([^<]*)/g)].map(([, text]) => text);

  it('has both, in the order of the settings, then by name', async () => {
    const side = { '/docs': [{ text: 'All', pages: ['index', 'examples'] }] };
    const { read } = await make(files, { sources, side });
    for (const page of ['docs/index.html', 'docs/examples/index.html'])
      expect(texts(read(page))).toEqual(['Start', 'Examples', 'Classes', 'Safety']);
    expect(read('docs/safety/index.html')).toContain('href="https://github.com/me/pkg/edit/main/docs/safety.md"');
    expect(read('docs/examples/index.html')).not.toContain('/edit/');
    expect(read('docs/index.html')).toMatch(/rel="next" href="\/docs\/examples\/"/);
  });

  it('still refuses two guides at one address', async () => {
    const both = { ...files, 'more/safety.md': '# Mine' };
    await expect(make(both, { sources })).rejects.toThrow('has the address /docs/safety/, as');
  });
});

describe('an example without its code', () => {
  const tea = 'export default () => <p>Tea</p>;';
  const only = (code: string, info = '') => `# A\n\nBefore.\n\n\`\`\`tsx live=only${info}\n${code}\`\`\`\n\nAfter.\n`;

  it('is only its place, on the page, in the Markdown and in the search', async () => {
    const { read, assets } = await make({ 'docs/index.md': only(`${tea}\n`) });
    const page = read('index.html');
    expect(page).toMatch(
      /<div class="run alone" role="group" aria-label="Example 1" data-live="[^"]+" data-failed="[^"]+"><\/div>/,
    );
    expect(page).not.toContain('<pre');
    expect(read('index.md')).toBe('# A\n\nBefore.\n\nAfter.\n');
    expect(read(`assets/${assets.find((name) => name.startsWith('search-en'))}`)).not.toContain('export default () =>');
  });

  it('may be empty when it names its file', async () => {
    const { root } = await make({ 'docs/index.md': only('', ' from=tea.tsx height=90'), 'docs/tea.tsx': tea });
    const scripts = readdirSync(join(root, 'dist/assets/live'));
    expect(scripts.some((name) => readFileSync(join(root, 'dist/assets/live', name), 'utf8').includes('Tea'))).toBe(
      true,
    );
    expect(existsSync(join(root, 'dist/assets/live.css'))).toBe(true);
  });

  it('cannot be a tab, and other empty blocks are still refused', async () => {
    await expect(make({ 'docs/index.md': only(tea, ' tab=a') })).rejects.toThrow('"live=only" shows no code');
    const files = { 'docs/index.md': '# A\n\n```tsx live from=tea.tsx\n```\n', 'docs/tea.tsx': tea };
    await expect(make(files)).rejects.toThrow('this is not as it stands in docs/tea.tsx');
  });
});

describe('a first page', () => {
  const home = (text: string) => ({ 'docs/index.md': `---\nhome: true\n---\n\n# Tea\n\nGood tea.\n\n${text}` });
  const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));

  it('makes no button of a picture with a link', async () => {
    const badges = '[![a](a.png)](a.md) [![b](a.png)](a.md)';
    const { read } = await make({ ...home(`${badges}\n\n[Go](a.md)`), 'docs/a.md': '# A', 'docs/a.png': png(2, 2) });
    expect(main(read('index.html')).match(/<p class="action">.*?<\/p>/gs)).toEqual([
      '<p class="action"><a href="/a/">Go</a></p>',
    ]);
  });

  it('puts the words of each section beside what it shows', async () => {
    const text =
      '[Go](a.md) [Look](a.md#a)\n\n## One\n\nWords.\n\n[More](a.md)\n\n- a\n- b\n\nLast.\n\n## Two\n\nOnly words.[^1]\n\n[^1]: Yes.\n';
    const { read } = await make({ ...home(text), 'docs/a.md': '# A' });
    const drawn = main(read('index.html')).replace(/\s*\n\s*/g, '');
    expect(drawn).toContain(
      '<p class="action"><a href="/a/">Go</a> <a href="/a/#a">Look</a></p><section><div class="words"><h2 id="one">',
    );
    expect(drawn).toMatch(
      /<a href="\/a\/">More<\/a><\/p><\/div><div class="shown"><ul>.*<\/ul><p>Last\.<\/p><\/div><\/section><section><div class="words"><h2 id="two">/,
    );
    // Footnotes are of the whole page.
    expect(drawn).toMatch(
      /<\/div><\/section><section class="footnotes"|<\/div><\/section><(?:section|hr|div)[^>]*foot/,
    );
    expect(drawn.match(/<section/g)?.length).toBe(drawn.match(/<\/section>/g)?.length);
  });

  it.each([
    ['code', '```sh\na\n```'],
    ['tabs', '```sh tab=a\na\n```\n\n```sh tab=b\nb\n```'],
    ['a table', '| A |\n| --- |\n| b |'],
    ['a picture', '![Leaf](leaf.png)'],
    ['an example', '```tsx live=only\nexport default () => <p>Tea</p>;\n```'],
  ])('knows %s', async (_, shown) => {
    const { read } = await make({ ...home(`## One\n\nWords.\n\n${shown}\n`), 'docs/leaf.png': png(2, 2) });
    expect(main(read('index.html'))).toMatch(/<p>Words\.<\/p>\s*<\/div>\s*<div class="shown">\s*<\w/);
  });

  it('leaves other guides as they are', async () => {
    const { read } = await make({ 'docs/index.md': '# A\n\n## B\n\n- c' });
    expect(main(read('index.html'))).not.toContain('<section');
  });
});

it('a guide can be copied as Markdown', async () => {
  const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
  const { read } = await make(
    { 'docs/a.md': '# A', 'docs/b.md': '# B', 'docs/bn/a.md': '# ক' },
    { languages, base: '/x' },
  );
  expect(read('a/index.html')).toContain('data-copy-page="/x/a/index.md"');
  expect(read('bn/a/index.html')).toContain('data-copy-page="/x/bn/a/index.md"');
  // Not translated: the text of the original.
  expect(read('bn/b/index.html')).toContain('data-copy-page="/x/b/index.md"');
  expect(read('index.html')).not.toContain('data-copy-page');
});
