import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { build, check } from '../src/build/index.js';
import { dev } from '../src/dev/index.js';
import { readFiles } from '../src/dev/send.js';
import type { Config } from '../src/index.js';
import { folder, settings } from './folder.js';
import { ask } from './request.js';

vi.setConfig({ testTimeout: 20_000 });

const EDIT = 'https://github.com/me/tea/edit/main/docs/:path';
const LANGUAGES = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
const site = (without: string[], source: object = {}, rest: Config = {}) =>
  settings({ sources: [{ from: 'docs', at: '/tea', without, ...source }], ...rest });

/** The addresses of the guides that a site has. */
async function pagesOf(files: Record<string, string>, without: string[], rest?: Config) {
  const root = folder({ ...files, 'press.config.js': site(without, {}, rest) });
  await build(root);
  return [...readFiles(join(root, 'dist')).keys()].filter((name) => /^(?:bn\/)?tea\/.*html$/.test(name)).sort();
}

describe('guides that are left out', () => {
  const files = {
    'docs/index.md': '# Tea',
    'docs/cups.md': '# Cups',
    'docs/cupsize.md': '# Size',
    'docs/pots/index.md': '# Pots',
    'docs/pots/tin.md': '# Tin',
    'docs/pots/old/clay.md': '# Clay',
  };

  it.each([
    [['cups'], ['cupsize', '', 'pots', 'pots/old/clay', 'pots/tin']],
    [['pots'], ['cups', 'cupsize', '']],
    [['pots/index'], ['cups', 'cupsize', '', 'pots/old/clay', 'pots/tin']],
    [
      ['pots/old', 'pots/tin'],
      ['cups', 'cupsize', '', 'pots'],
    ],
    [['index'], ['cups', 'cupsize', 'pots', 'pots/old/clay', 'pots/tin']],
  ])('are a guide, or a folder with all in it: %j', async (without, pages) => {
    expect(await pagesOf(files, without)).toEqual(
      pages.map((name) => join('tea', name, 'index.html')).sort((a, b) => (a < b ? -1 : 1)),
    );
  });

  it('are left out in every language', async () => {
    const pages = await pagesOf({ ...files, 'docs/bn/cups.md': '# কাপ', 'docs/bn/index.md': '# চা' }, ['cups', 'pots'], {
      languages: LANGUAGES,
    });
    expect(pages).toEqual(['bn/tea/cupsize/', 'bn/tea/', 'tea/cupsize/', 'tea/'].map((name) => `${name}index.html`));
  });

  it('must be there', async () => {
    const wrong = ['relasing', 'cups.md', 'bn/cups', '', '/'];
    const root = folder({
      ...files,
      'docs/bn/x.md': '',
      'press.config.js': site(['cups', ...wrong], {}, { languages: LANGUAGES }),
    });
    await expect(build(root)).rejects.toThrow(
      `5 problems${wrong.map((name) => `\n  press.config.js "sources[0].without" names "${name}", but there is no such guide or folder`).join('')}`,
    );
  });

  it('are nowhere in the site, and not looked at', async () => {
    const root = folder({
      'docs/index.md': '# Tea\n\n[x](SECRET.md#any)',
      'docs/a.md': '# A',
      // Wrong in every way.
      'docs/SECRET.md': '# SECRET\n\n#### SECRET\n\n[x](nope.md)\n\n```ts\nSECRET(\n```\n\n```tsx live\nSECRET\n```',
      'press.config.js': site(['SECRET'], { edit: EDIT }, { site: 'https://tea.example' }),
    });
    expect((await check(root)).pages).toBe(2);
    await build(root);
    for (const [name] of readFiles(join(root, 'dist'))) {
      expect(name).not.toContain('SECRET');
      const text = readFileSync(join(root, 'dist', name), 'utf8');
      // Only the link that the guide itself has.
      expect(text.replaceAll('blob/main/docs/SECRET.md#any', ''), name).not.toContain('SECRET');
    }
  });

  it('cannot stand in the side list', async () => {
    const side = { '/tea': [{ text: 'All', pages: ['cups'] }] };
    const root = folder({ ...files, 'press.config.js': site(['cups'], {}, { side }) });
    await expect(build(root)).rejects.toThrow('"side./tea" names "cups", but there is no such page');
  });
});

describe('a link to a guide that is left out', () => {
  const files = {
    'docs/index.md': '# Tea\n\n[x](inside.md#one)',
    'docs/inside.md': '# Inside',
  };

  it('leads to its file in the repository', async () => {
    const root = folder({
      ...files,
      'docs/bn/index.md': '# চা\n\n[x](inside.md#one)',
      'press.config.js': site(['inside'], { edit: EDIT }, { languages: LANGUAGES }),
    });
    await build(root);
    const there = 'https://github.com/me/tea/blob/main/docs/inside.md#one';
    for (const page of ['tea/index', 'bn/tea/index']) {
      expect(readFileSync(join(root, 'dist', `${page}.html`), 'utf8')).toContain(`<a href="${there}">`);
      expect(readFileSync(join(root, 'dist', `${page}.md`), 'utf8')).toContain(`(${there})`);
    }
  });

  it('leads to its page in another source that has it', async () => {
    const sources = [
      { from: 'docs', at: '/tea', without: ['inside'] },
      { from: 'docs', at: '/all' },
    ];
    const root = folder({ ...files, 'docs/inside.md': '# Inside\n\n## One', 'press.config.js': settings({ sources }) });
    await build(root);
    expect(readFileSync(join(root, 'dist/tea/index.html'), 'utf8')).toContain('<a href="/all/inside/#one">');
  });

  it('says what is wrong when nobody knows where that is', async () => {
    const root = folder({
      ...files,
      'docs/bn/a.md': '\n[x](inside.md)',
      'press.config.js': site(['inside'], {}, { languages: LANGUAGES }),
    });
    await expect(build(root)).rejects.toThrow(
      `docs/index.md:3 "inside.md" is left out by "without". With "edit" in its source, the link leads to its file`,
    );
    await expect(build(root)).rejects.toThrow('docs/bn/a.md:2 "inside.md" is left out by "without"');
  });
});

it('bspress dev follows what is left out', async () => {
  const root = folder({
    'docs/index.md': '# Tea',
    'docs/inside.md': '# Inside',
    'press.config.js': site([]),
  });
  const said: string[] = [];
  const say = (text: string) => void said.push(text);
  const server = await dev(root, { port: 0, host: 'localhost', print: say, error: say });
  const page = async (path: string) => (await ask(server.urls[0]!, path)).body;
  try {
    expect(await page('/tea/')).toContain('>Inside</a>');
    writeFileSync(join(root, 'press.config.js'), site(['inside']));
    await expect.poll(() => page('/tea/'), { timeout: 4000 }).not.toContain('>Inside</a>');
    expect(await page('/tea/inside/')).toContain('There is no page at this address');
    rmSync(join(root, 'docs/inside.md'));
    await expect.poll(() => page('/tea/'), { timeout: 4000 }).toContain('names "inside", but there is no such');
    writeFileSync(join(root, 'docs/inside.md'), '# Again');
    await expect.poll(() => page('/tea/'), { timeout: 4000 }).toContain('>Tea</h1>');
    writeFileSync(join(root, 'press.config.js'), site([]));
    await expect.poll(() => page('/tea/'), { timeout: 4000 }).toContain('>Again</a>');
  } finally {
    await server.close();
  }
});
