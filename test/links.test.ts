import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config/index.js';
import { findPages } from '../src/pages/find.js';
import { type Answer, createLinks } from '../src/pages/links.js';
import { folder, png, settings } from './folder.js';

const EDIT = 'https://github.com/a/b/edit/main/ui/docs/:path';
const files = {
  'guide/index.md': '# Home\n\n## One two',
  'guide/a b.md': '# A',
  'guide/বই.md': '# বই\n\n## পড়া',
  'guide/100%.md': '# C',
  'guide/forms/README.md': '# Forms',
  'guide/forms/select.md': '# Select\n\n## Size',
  'guide/data.json': '{}',
  'guide/pic.png': png(3, 4) as unknown as string,
  'guide/broken.png': 'no',
  'guide/film.mp4': '',
  'guide/bn/index.md': '# বাংলা',
  'guide/bn/pic.png': png(5, 6) as unknown as string,
  'b/README.md': '# B',
  'b/ui/docs/button.md': '# Button',
  'b/ui/docs/a cup.md': '# A cup',
  'b/ui/docs/ex ample.ts': '',
  'b/top.png': png(1, 1) as unknown as string,
};
async function links(base = '/') {
  const config = {
    base,
    sources: [
      { from: 'guide', at: '/' },
      { from: 'b/ui/docs', at: '/ui', edit: EDIT },
    ],
    languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
  };
  const read = await readConfig(folder({ ...files, 'press.config.js': settings(config) }));
  const { pages } = findPages(read);
  const all = createLinks(read, pages);
  const page = (path: string) => pages.find((each) => each.path === path) ?? pages[0]!;
  return {
    all,
    // Where the plain text leads is tried in share.test.ts.
    link: (from: string, href: string): Answer => ({ ...all.link(page(from), href), plain: undefined }),
    picture: (from: string, href: string) => all.picture(page(from), href),
  };
}

describe('links between guides', () => {
  it.each([
    ['/', './forms/select.md', '/forms/select/'],
    ['/', 'forms/select.md#size', '/forms/select/#size'],
    ['/', './forms/select.md?x=1#size', '/forms/select/?x=1#size'],
    ['/', './forms/../forms//select.md', '/forms/select/'],
    ['/', 'forms', '/forms/'],
    ['/', './forms/', '/forms/'],
    ['/forms/select/', '..', '/'],
    ['/forms/select/', '.', '/forms/'],
    ['/forms/select/', '../index.md#one-two', '/#one-two'],
    ['/', 'a%20b.md', '/a%20b/'],
    ['/', '100%25.md', '/100%25/'],
    [
      '/',
      `${encodeURIComponent('বই')}.md#${encodeURIComponent('পড়া')}`,
      `/${encodeURIComponent('বই')}/#${encodeURIComponent('পড়া'.normalize('NFC'))}`,
    ],
    ['/', '#one-two', '#one-two'],
    ['/', '#', '#'],
    ['/', '#top', '#top'],
    ['/', '/ui/button', '/ui/button/'],
    ['/', '/ui/button/#button', '/ui/button/#button'],
    ['/', '../b/ui/docs/button.md', '/ui/button/'],
    ['/ui/button/', '../../../guide/forms/select.md#size', '/forms/select/#size'],
    ['/bn/', '../index.md', '/'],
    ['/', 'bn/index.md', '/bn/'],
    ['/', 'https://x.y/a?b#c', 'https://x.y/a?b#c'],
    ['/', '//x.y/a', '//x.y/a'],
    ['/', 'mailto:a@b.c', 'mailto:a@b.c'],
    ['/', 'tel:+880', 'tel:+880'],
  ])('from %s: %s', async (from, href, expected) => {
    expect((await links()).link(from, href)).toEqual({ href: expected });
    const based = expected.startsWith('/') && !expected.startsWith('//') ? `/x${expected}` : expected;
    expect((await links('/x')).link(from, href)).toEqual({ href: based });
  });

  it.each([
    ['', 'leads nowhere'],
    ['./nope.md', 'there is no "./nope.md"'],
    ['./Forms/Select.md#size', 'there is no "./Forms/Select.md"'],
    ['./forms/select.md#sise', 'there is no section "#sise" in guide/forms/select.md'],
    ['#nope', 'there is no section "#nope" in guide/index.md'],
    ['/nope', 'there is no page at /nope'],
    ['/forms/select.md', 'there is no page at /forms/select.md'],
    ['./data.json', 'is not a guide'],
    ['../b/README.md', 'is not a guide'],
    ['%00', 'there is no'],
    ['javascript:x', 'a link to "javascript:" is not allowed'],
    ['\u0001java\tscript:x', 'a link to "javascript:" is not allowed'],
  ])('says what is wrong with %j', async (href, problem) => {
    expect((await links()).link('/', href).problem).toContain(problem);
  });
});

describe('addresses of the place of a source', () => {
  const ON = 'https://github.com/a/b/blob/main/ui/docs';

  it.each([
    [`${ON}/button.md`, '/ui/button/'],
    [`${ON}/button.md#button`, '/ui/button/#button'],
    [`${ON}/button.md#`, '/ui/button/#'],
    [`${ON}/../docs/a%20cup.md`, '/ui/a%20cup/'],
    ['HTTPS://GitHub.com/a/b/blob/main/ui/docs/button.md', '/ui/button/'],
    // Not a guide, not of that source, or asked for as something else.
    ...[
      `${ON}/ex%20ample.ts`,
      `${ON}/nope.md`,
      `${ON}/button.md/x`,
      `${ON}/button.md?plain=1`,
      `${ON}/button.md#L3-L5`,
      `${ON}/..%2f..%2fREADME.md`,
      'https://github.com/a/b/blob/main/README.md',
      'https://github.com/a/b/blob/next/ui/docs/button.md',
      'https://github.com/a/b/edit/main/ui/docs/button.md',
      'https://github.com/a/b',
      'https://github.com/x/b/blob/main/ui/docs/button.md',
      'https://github.com:x/a',
    ].map((href) => [href, href]),
  ])('lead to the page when there is one: %s', async (href, expected) => {
    for (const from of ['/', '/ui/button/']) expect((await links()).link(from!, href!)).toEqual({ href: expected });
  });

  it('must name a section that is there', async () => {
    expect((await links()).link('/', `${ON}/button.md#nope`).problem).toBe(
      'there is no section "#nope" in b/ui/docs/button.md',
    );
  });
});

describe('links out of the guides', () => {
  it('lead to the place of the source', async () => {
    const { link } = await links();
    expect(link('/ui/button/', '../../README.md#store')).toEqual({
      href: 'https://github.com/a/b/blob/main/README.md#store',
    });
    expect(link('/ui/button/', './ex%20ample.ts')).toEqual({
      href: 'https://github.com/a/b/blob/main/ui/docs/ex%20ample.ts',
    });
  });

  it('do not leave the repository', async () => {
    const { link } = await links();
    expect(link('/ui/button/', '../../../guide/data.json').problem).toContain('is not a guide');
  });
});

describe('pictures', () => {
  it('are copied, with their size', async () => {
    const { picture, link, all } = await links('/x');
    expect(picture('/forms/select/', '../pic.png')).toEqual({ href: '/x/pic.png', width: 3, height: 4 });
    expect(picture('/bn/', './pic.png')).toEqual({ href: '/x/bn/pic.png', width: 5, height: 6 });
    expect(link('/', './pic.png')).toEqual({ href: '/x/pic.png' });
    expect([...all.pictures.keys()]).toEqual(['/pic.png', '/bn/pic.png']);
    expect(picture('/', 'https://x.y/z.png')).toEqual({ href: 'https://x.y/z.png' });
  });

  it.each([
    ['./nope.png', 'there is no picture "./nope.png"'],
    ['./forms', 'there is no picture "./forms"'],
    ['./broken.png', 'the size of "./broken.png" cannot be read'],
    ['./film.mp4', '"./film.mp4" is not a picture'],
    ['../b/top.png', '"../b/top.png" is outside the folder of its guides'],
    ['/pic.png', 'write "/pic.png" as seen from the guide'],
    ['data:image/png;base64,x', '"data:" is not allowed'],
    ['mailto:x', '"mailto:" is not allowed'],
    ['', 'there is no picture'],
  ])('says what is wrong with %j', async (href, problem) => {
    expect((await links()).picture('/', href).problem).toContain(problem);
  });

  it('are the same picture in both ways to type a letter', async () => {
    const root = folder({ 'docs/a.md': '', 'docs/ব\u09A1\u09BC.png': png(1, 1) });
    const read = await readConfig(root);
    const { pages } = findPages(read);
    const all = createLinks(read, pages);
    // Only some disks find a name typed the other way.
    const ways = ['ব\u09A1\u09BC.png', 'ব\u09DC.png'].filter((name) => existsSync(join(root, 'docs', name)));
    for (const name of ways)
      expect(all.picture(pages[0]!, name)).toMatchObject({ href: `/${encodeURIComponent('ব\u09A1\u09BC.png')}` });
    expect(all.pictures.size).toBe(1);
  });

  it('need the capitals of the file, also on a disk that accepts others', async () => {
    const root = folder({ 'docs/a.md': '', 'docs/Shots/p.png': png(1, 1) });
    symlinkSync('Shots', join(root, 'docs/link'));
    const read = await readConfig(root);
    const { pages } = findPages(read);
    const all = createLinks(read, pages);
    const isStrict = !existsSync(join(root, 'docs/shots'));
    for (const name of ['shots/p.png', 'Shots/P.png', 'link/P.png'])
      for (const { problem } of [all.picture(pages[0]!, name), all.link(pages[0]!, name)]) {
        const right = name.replace('shots', 'Shots').replace('P.', 'p.');
        expect(problem).toContain(isStrict ? 'there is no' : `"${name}" is named "${right}". Capitals matter`);
      }
    for (const name of ['Shots/p.png', './Shots/../Shots/p.png', 'link/p.png'])
      expect(all.picture(pages[0]!, name).problem, name).toBeUndefined();
  });

  it('cannot share an address', async () => {
    const root = folder({
      'a/x.md': '',
      'a/p.png': png(1, 1),
      'b/y.md': '',
      'b/P.png': png(2, 2),
      'press.config.js': settings({
        sources: [
          { from: 'a', at: '/' },
          { from: 'b', at: '/' },
        ],
      }),
    });
    const read = await readConfig(root);
    const { pages } = findPages(read);
    const all = createLinks(read, pages);
    expect(all.picture(pages[0]!, 'p.png').problem).toBeUndefined();
    expect(all.picture(pages[1]!, 'P.png').problem).toContain('a/p.png');
  });
});
