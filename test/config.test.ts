import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config/index.js';
import { defineConfig } from '../src/index.js';
import { parts } from '../src/theme/index.js';
import { english } from '../src/theme/texts.js';
import { folder, png, settings } from './folder.js';

const read = (config: unknown, files: Record<string, string> = { 'docs/a.md': '# A' }) =>
  readConfig(folder({ ...files, 'press.config.js': settings(config) }));

describe('settings', () => {
  it('gives back what it gets', () => {
    const config = { title: 'Tea' };
    expect(defineConfig(config)).toBe(config);
  });

  it('takes docs/ at / when there is no settings file', async () => {
    const root = folder({ 'docs/a.md': '# A' });
    expect(await readConfig(root)).toEqual({
      folder: root,
      file: undefined,
      title: undefined,
      site: '',
      base: '/',
      sources: [{ from: join(root, 'docs'), at: '/', edit: undefined, without: [] }],
      side: {},
      languages: [{ code: 'en', name: 'English', from: undefined, texts: english }],
      moved: {},
      updated: false,
      softNav: false,
      nav: [],
      theme: undefined,
      picture: undefined,
      parts,
      markdown: undefined,
      head: undefined,
      onBuilt: undefined,
      files: [],
    });
  });

  it('reads TypeScript, and what it imports', async () => {
    const root = folder({
      'docs/a.md': '',
      'name.ts': `export enum Name { Site = 'Tea' }`,
      'press.config.ts': `import { Name } from './name.ts';\nexport default { title: Name.Site as string, base: '/tea' };`,
    });
    expect(await readConfig(root)).toMatchObject({ title: 'Tea', base: '/tea/', file: 'press.config.ts' });
  });

  it('names every file it was made from', async () => {
    const root = folder({
      'docs/a.md': '',
      'name.ts': `export const title = 'Tea';`,
      'theme.css': '',
      'day.json': '{ "tokenColors": [] }',
      'night.json': '{ "tokenColors": [] }',
      'press.config.ts': `import { title } from './name.ts';\nexport default { title, theme: 'theme.css', codeTheme: { light: 'day.json', dark: 'night.json' } };`,
    });
    const names = ['day.json', 'name.ts', 'night.json', 'press.config.ts', 'theme.css'];
    expect((await readConfig(root)).files.sort()).toEqual(names.map((name) => join(root, name)));
  });

  it('says what is wrong with a theme for code', async () => {
    const rule = (foreground: string) =>
      JSON.stringify({ tokenColors: [{ scope: 'comment', settings: { foreground } }] });
    for (const [text, message] of [
      ['{ // no', 'is not JSON'],
      ['[]', 'has no list "tokenColors"'],
      ['{ "tokenColors": "./more.tmTheme" }', 'has no list "tokenColors"'],
      ['{ "include": "./more.json", "tokenColors": [] }', 'has an "include"'],
      [rule('red;}'), '"red;}" is not a colour such as "#224bb2"'],
      ['{ "colors": { "editor.foreground": "x" }, "tokenColors": [] }', '"x" is not a colour'],
    ] as const) {
      const root = folder({
        'docs/a.md': '',
        'day.json': rule('#123'),
        'night.json': text,
        'press.config.js': settings({ codeTheme: { light: './day.json', dark: './night.json' } }),
      });
      await expect(readConfig(root), text).rejects.toThrow(`"codeTheme.dark": "./night.json" `);
      await expect(readConfig(root), text).rejects.toThrow(message);
    }
  });

  it('reads the picture for other sites, and says when it is damaged', async () => {
    const config = settings({ site: 'https://বই.example/', picture: { from: './p.PNG', text: 'Tea' } });
    const root = folder({ 'docs/a.md': '', 'p.PNG': png(1200, 630), 'press.config.js': config });
    const { site, picture, files } = await readConfig(root);
    expect(site).toBe('https://xn--b5b7e.example');
    expect(picture).toMatchObject({ type: 'png', width: 1200, height: 630, text: 'Tea' });
    expect(files).toContain(join(root, 'p.PNG'));
    // Where capitals make no difference.
    if (existsSync(join(root, 'p.png'))) {
      writeFileSync(join(root, 'press.config.js'), config.replace('p.PNG', 'p.png'));
      await expect(readConfig(root)).rejects.toThrow('"picture.from": "./p.png" is named "p.PNG". Capitals matter');
      writeFileSync(join(root, 'press.config.js'), config);
    }
    writeFileSync(join(root, 'p.PNG'), 'no');
    await expect(readConfig(root)).rejects.toThrow('"picture.from": the size of "./p.PNG" cannot be read');
  });

  it('reads press.config.mjs too', async () => {
    const root = folder({ 'docs/a.md': '', 'press.config.mjs': settings({ title: 'Tea' }) });
    expect((await readConfig(root)).title).toBe('Tea');
  });

  it('finds the sources from the folder of the settings', async () => {
    const root = folder({
      'site/press.config.js': settings({ sources: [{ from: '../ui', at: 'ui' }] }),
      'ui/a.md': '',
    });
    await expect(readConfig(join(root, 'site'))).rejects.toThrow('"sources[0].at" must start with "/"');
    const good = folder({
      'site/press.config.js': settings({ sources: [{ from: '../ui', at: '/ui/' }] }),
      'ui/a.md': '',
    });
    expect((await readConfig(join(good, 'site'))).sources).toEqual([
      { from: join(good, 'ui'), at: '/ui/', edit: undefined, without: [] },
    ]);
  });

  it.each([
    [{ sourcs: [] }, 'press.config.js: there is no setting "sourcs". There are: title, site, base, sources, side'],
    [{ sources: [{ from: 'docs', at: '/', path: 1 }] }, 'there is no setting "sources[0].path"'],
    [{ title: 5 }, '"title" must be a text'],
    [{ sources: {} }, '"sources" must be a list'],
    [{ sources: [] }, '"sources" must name at least one folder'],
    [{ sources: ['docs'] }, '"sources[0]" must be an object'],
    [{ sources: [{ from: 'docs' }] }, '"sources[0].at" is missing'],
    [{ sources: [{ from: 'nope', at: '/' }] }, '"sources[0].from": there is no folder "nope"'],
    [{ sources: [{ from: 'docs/a.md', at: '/' }] }, '"sources[0].from": there is no folder "docs/a.md"'],
    [{ sources: [{ from: 'docs', at: '/../x' }] }, '"sources[0].at" must be an address without ".."'],
    [{ sources: [{ from: 'docs', at: '/%2e%2e/x' }] }, '"sources[0].at" must be an address without ".."'],
    [{ sources: [{ from: 'docs', at: '/a?b' }] }, '"sources[0].at" must be an address without'],
    [{ sources: [{ from: 'docs', at: '/', edit: 'https://x.y/docs' }] }, '"sources[0].edit" must be'],
    [{ sources: [{ from: 'docs', at: '/', edit: 'javascript::path' }] }, '"sources[0].edit" must be'],
    [{ sources: [{ from: 'docs', at: '/', without: 'a' }] }, '"sources[0].without" must be a list'],
    [{ sources: [{ from: 'docs', at: '/', without: [5] }] }, '"sources[0].without[0]" must be a text'],
    [{ base: 'docs' }, '"base" must start with "/"'],
    [{ base: '//evil.example' }, '"base" must be an address without'],
    [{ side: { ui: [] } }, '"side.ui" must start with "/"'],
    [{ side: { '/ui': [{ text: 'Forms' }] } }, '"side./ui[0].pages" is missing'],
    [{ side: { '/ui': [{ text: 'Forms', pages: [1] }] } }, '"side./ui[0].pages[0]" must be a text'],
    [{ languages: {} }, '"languages" must have at least one language'],
    [{ languages: { 'not a language': { name: 'x' } } }, '"languages.not a language" is not the code of a language'],
    [{ languages: { en: { name: 'English', from: 'en' } } }, '"languages.en" is the first language'],
    [{ languages: { en: { name: 'English' }, bn: { name: 'বাংলা' } } }, '"languages.bn.from" is missing'],
    [
      { languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: '../bn' } } },
      '"languages.bn.from" must be a folder inside the sources',
    ],
    [
      { languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } } },
      '"languages.bn.from": there is no folder "bn" in any source',
    ],
    [{ moved: { old: '/a' } }, '"moved.old" must start with "/"'],
    [{ moved: { '/old': 'a' } }, '"moved./old" must be an address of this site, or start with "https://"'],
    [{ moved: { '/old': 'https://' } }, '"moved./old" must be an address of this site, or start with "https://"'],
    [{ sources: [{ from: 'docs', at: '/', edit: 'https://a b/:path' }] }, '"sources[0].edit" must be'],
    [{ moved: { '/a%00': '/' } }, '"moved./a%00" must be an address without'],
    [{ moved: { '/.bspress/x': '/' } }, '"moved./.bspress/x" cannot start with "/.bspress"'],
    [{ moved: { '/%2eGit/hooks': '/' } }, '"moved./%2eGit/hooks" cannot start with "/.Git"'],
    [{ sources: [{ from: 'docs', at: '/.git' }] }, '"sources[0].at" cannot start with "/.git"'],
    [
      { languages: { en: { name: 'x' }, bn: { name: 'x', from: 'a' }, ar: { name: 'x', from: 'A' } } },
      '"languages.ar.from" is the folder of "bn"',
    ],
    [{ moved: { '/': '/a' } }, '"moved./" is the first page'],
    [{ nav: [{ text: 'A' }] }, '"nav[0].to" is missing'],
    [{ nav: [{ text: 'A', to: 'javascript:alert' }] }, '"nav[0].to" must be an address of this site'],
    [{ nav: [{ text: { xx_: 'A' }, to: '/' }] }, '"nav[0].text.xx_" is not the code of a language'],
    [{ nav: [{ text: {}, to: '/' }] }, '"nav[0].text" must have a text'],
    [{ nav: [{ text: 5, to: '/' }] }, '"nav[0].text" must be a text, or one for each language'],
    [{ nav: [{ text: null, to: '/' }] }, '"nav[0].text" must be an object'],
    [{ theme: 5 }, '"theme" must be a text'],
    [{ theme: 'nope.css' }, '"theme": there is no file "nope.css"'],
    [{ codeTheme: 'a.json' }, '"codeTheme" must be an object'],
    [{ codeTheme: { light: 'a.json' } }, '"codeTheme.dark" is missing'],
    [{ codeTheme: { light: 'a.json', dark: 'b.json' } }, '"codeTheme.light": there is no file "a.json"'],
    [{ theme: 'docs' }, '"theme": there is no file "docs"'],
    [{ site: 'x.y' }, '"site" must be the start of an address, such as "https://docs.example.com"'],
    [{ site: 'http://' }, '"site" must be the start of an address'],
    [{ site: 'https://x.y/docs' }, '"site" must be the start of an address'],
    [{ site: 'https://x.y/?a' }, 'What comes after it is "base"'],
    [{ site: 'https://a:b@x.y' }, '"site" must be the start of an address'],
    [{ site: 'javascript:x' }, '"site" must be the start of an address'],
    [{ picture: { from: 'a.png', text: 'A' } }, '"picture" needs "site" too'],
    [{ site: 'https://x.y', picture: { from: 'a.png' } }, '"picture.text" is missing'],
    [{ site: 'https://x.y', picture: { from: 'nope.png', text: 'A' } }, '"picture.from": there is no file "nope.png"'],
    [{ site: 'https://x.y', picture: { from: 'a.svg', text: 'A' } }, '"picture.from" must be a PNG, JPEG, GIF or'],
    [{ site: 'https://x.y', picture: { from: 'docs/a.md', text: 'A' } }, '"picture.from" must be a PNG, JPEG, GIF or'],
    [{ parts: { Header: 'x' } }, '"parts.Header" must be a function'],
    [{ parts: { Heder: 'x' } }, 'there is no setting "parts.Heder". There are: Layout, Header'],
    [{ softNav: 'yes' }, '"softNav" must be true or false'],
    [{ markdown: 'x' }, '"markdown" must be a function'],
    [{ head: [] }, '"head" must be a function'],
    [{ onBuilt: {} }, '"onBuilt" must be a function'],
    [{ languages: { en: { name: 'x', texts: { nxt: 'x' } } } }, 'there is no setting "languages.en.texts.nxt"'],
    [null, 'press.config.js'],
    [[], 'press.config.js could not be read: config must export or return an object'],
  ])('refuses %j', async (config, message) => {
    await expect(read(config)).rejects.toThrow(message);
    await expect(read(config)).rejects.toThrow(/^@brishstack\/press: /);
  });

  it('finds the folder of a language in its own capitals only', async () => {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'text/bn' } };
    const wrong = read({ languages }, { 'docs/a.md': '', 'docs/text/BN/a.md': '' });
    await expect(wrong).rejects.toThrow('"languages.bn.from": there is no folder "text/bn" in any source');
    const sources = [
      { from: 'docs', at: '/' },
      { from: 'ui', at: '/ui' },
    ];
    const one = { 'docs/text/bn/a.md': '', 'ui/a.md': '' };
    expect((await read({ languages, sources }, one)).languages).toHaveLength(2);
  });

  it('says so when there is nothing to read', async () => {
    await expect(readConfig(folder())).rejects.toThrow('there is no folder "docs", and no press.config.ts');
  });

  it('reads softNav and extensibility hooks', async () => {
    const root = folder({
      'docs/a.md': '# A',
      'press.config.ts': `
        export default {
          softNav: true,
          markdown: () => {},
          head: (page) => ['<meta name="x-path" content="' + page.path + '">'],
          onBuilt: () => {},
        };
      `,
    });
    const config = await readConfig(root);
    expect(config.softNav).toBe(true);
    expect(typeof config.markdown).toBe('function');
    expect(typeof config.head).toBe('function');
    expect(typeof config.onBuilt).toBe('function');
    expect(
      config.head?.({
        path: '/a/',
        title: 'A',
        description: '',
        language: 'en',
        isHome: false,
        isMissing: false,
      }),
    ).toEqual(['<meta name="x-path" content="/a/">']);
  });

  it('names the file when it has a fault', async () => {
    const root = folder({ 'press.config.ts': 'export default {' });
    await expect(readConfig(root)).rejects.toThrow('@brishstack/press: press.config.ts could not be read');
    const throws = folder({ 'press.config.js': `throw new Error('no tea')` });
    await expect(readConfig(throws)).rejects.toThrow('no tea');
    const empty = folder({ 'press.config.js': 'export const title = 1' });
    await expect(readConfig(empty)).rejects.toThrow('@brishstack/press: press.config.js');
  });
});
