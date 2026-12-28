import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { build, check } from '../src/build/index.js';
import { createShare } from '../src/build/share.js';
import type { Settings } from '../src/config/index.js';
import type { Config } from '../src/index.js';
import type { Page } from '../src/pages/find.js';
import { folder, png, settings } from './folder.js';

vi.setConfig({ testTimeout: 20_000 });

const languages: Config['languages'] = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
const site = 'https://tea.example';

async function make(files: Record<string, string | Uint8Array>, config: Config = {}) {
  const root = folder({ ...files, 'press.config.js': settings(config) });
  await build(root);
  const read = (path: string) => readFileSync(join(root, 'dist', path), 'utf8');
  return { root, read, has: (path: string) => existsSync(join(root, 'dist', path)) };
}
const head = (html: string) => html.slice(0, html.indexOf('</head>'));
/** The tags of the head that others read, without the ones of the page itself. */
const told = (html: string) =>
  head(html)
    .split('\n')
    .filter((line) => /^<(?:link rel="(?:canonical|alternate)|meta (?:property|name="twitter))/.test(line));
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const hrefs = (html: string) => [...main(html).matchAll(/<a href="([^"]*)"/g)].map(([, href]) => href);

describe('a guide that is not translated', () => {
  const files = {
    'docs/index.md': '# Tea',
    'docs/water.md':
      '# Hot water\n\n[Cups](cups.md#small), [here](#one), [top](/cups#small), [more](more.md)\n\n## One',
    'docs/cups.md': '# Cups\n\n## Small',
    'docs/more.md': 'No heading, [in Bangla](bn/cups.md)\n\n> [!NOTE]\n> x',
    'docs/bn/index.md': '# চা\n\n[Water](water.md#one), [more](./more.md), [in English](../water.md)',
    'docs/bn/cups.md': '# কাপ\n\n## ছোট',
  };

  it('has its place there, and says so, each part in its language', async () => {
    const { read } = await make(files, { languages });
    const page = read('bn/water/index.html');
    expect(page).toContain('<html lang="bn" dir="ltr" data-spaced>');
    expect(page).toMatch(/<p class="note[^"]*" role="note">এই গাইডটি এখনো অনুবাদ করা হয়নি/);
    expect(page).toContain('<div class="guide" lang="en" dir="ltr">');
    expect(page).toContain('পাতাটি');
    // The side list, the pages around it, and its sections.
    expect(page).toContain('<a class="row" href="/bn/water/" aria-current="page"><bdi lang="en">Hot water</bdi></a>');
    expect(page).toContain('<a class="row" href="/bn/cups/">কাপ</a>');
    expect(page).toContain('href="#one"><bdi lang="en">One</bdi></a>');
    expect(read('bn/cups/index.html')).toContain('<bdi lang="en">Hot water</bdi>');
    expect(page).toContain('<button type="button" class="copy" lang="bn" dir="ltr">');
    // Its own words are those of its language.
    expect(read('bn/more/index.html')).toContain('<p class="note-title">Note</p>');
    expect(read('bn/more/index.html')).toContain('<h1>More</h1>');
    for (const path of ['water/index.html', 'bn/cups/index.html']) {
      expect(read(path)).not.toContain('role="note"');
      expect(read(path)).not.toContain('<div class="guide" lang');
    }
  });

  it('is found by links, and leads on in the language of the page', async () => {
    const { root, read } = await make(files, { languages });
    expect(hrefs(read('bn/index.html'))).toEqual(['/bn/water/#one', '/bn/more/', '/water/']);
    // The translation of the cups has no section of that name.
    expect(hrefs(read('bn/water/index.html'))).toEqual(['/bn/cups/', '#one', '/bn/cups/', '/bn/more/']);
    expect(hrefs(read('bn/more/index.html'))).toEqual(['/bn/cups/']);
    expect(await check(root)).toMatchObject({ pages: 6 });
  });

  it('is told of by a link that leads to none in any language, and by one from the first', async () => {
    const wrong = {
      'docs/bn/index.md': '# চা\n\n[x](nope.md)\n[y](water.md#nope)\n[z](Water.md)',
      'docs/more.md': '[in Bangla](bn/water.md)',
    };
    await expect(make({ ...files, ...wrong }, { languages })).rejects.toThrow(`4 problems
  docs/more.md:1 there is no "bn/water.md"
  docs/bn/index.md:3 there is no "nope.md"
  docs/bn/index.md:4 there is no section "#nope" in docs/water.md
  docs/bn/index.md:5 there is no "Water.md"`);
  });

  it('is found in folders and other sources too', async () => {
    const { read } = await make(
      {
        'a/index.md': '# A',
        'a/deep/README.md': '# Deep\n\n![p](p.png)',
        'a/deep/p.png': png(1, 2),
        'a/bn/x.md': '# ক\n\n[a](.) [b](deep) [c](deep/) [d](../../b/bn/y.md) [e](/bn/b/y)',
        'b/y.md': '# Y',
      },
      {
        base: '/s',
        languages,
        sources: [
          { from: 'a', at: '/' },
          { from: 'b', at: '/b' },
        ],
      },
    );
    expect(hrefs(read('bn/x/index.html'))).toEqual([
      ...['/s/bn/', '/s/bn/deep/', '/s/bn/deep/', '/s/bn/b/y/', '/s/bn/b/y/'],
    ]);
    expect(read('bn/deep/index.html')).toContain('<img src="/s/deep/p.png" alt="p" width="1" height="2">');
    expect(read('bn/deep/index.html')).toContain('<bdi lang="en">Deep</bdi>');
  });

  it('is that of the same source, when a file is in two', async () => {
    const { read } = await make(
      { 'a/x.md': '# X', 'a/bn/y.md': '# ক\n\n[x](x.md)' },
      {
        languages,
        sources: [
          { from: 'a', at: '/one' },
          { from: 'a', at: '/two' },
        ],
      },
    );
    expect(hrefs(read('bn/one/y/index.html'))).toEqual(['/bn/one/x/']);
    expect(hrefs(read('bn/two/y/index.html'))).toEqual(['/bn/two/x/']);
  });

  it('leaves alone what is there in a later language only', async () => {
    const { read, has } = await make({ ...files, 'docs/bn/only.md': '# শুধু' }, { languages });
    expect(has('only/index.html')).toBe(false);
    expect(read('bn/only/index.html')).toContain('<a class="row" href="/" hreflang="en"');
  });

  it('runs its own way between left and right', async () => {
    const { read } = await make(
      { 'docs/a.md': '# A', 'docs/ar/b.md': '# ب' },
      { languages: { en: { name: 'English' }, ar: { name: 'العربية', from: 'ar' } } },
    );
    expect(read('ar/a/index.html')).toContain('<html lang="ar" dir="rtl" data-spaced>');
    expect(read('ar/a/index.html')).toContain('<div class="guide" lang="en" dir="ltr">');
    const other = await make(
      { 'docs/a.md': '---\nhome: true\n---\n# أ', 'docs/en/b.md': '# B' },
      { languages: { ar: { name: 'العربية' }, en: { name: 'English', from: 'en' } } },
    );
    expect(other.read('en/a/index.html')).toContain('<html lang="en" dir="ltr">');
    expect(other.read('en/a/index.html')).toContain('<div class="guide home" lang="ar" dir="rtl" data-spaced="">');
    expect(other.read('en/a/index.html')).toContain('role="note"');
  });

  it('keeps the section in the list of languages where both pages have the same', async () => {
    const { read } = await make({ ...files, 'docs/bn/more.md': '# আরো\n\n## One' }, { languages });
    const same = (path: string) => read(path).match(/<a class="row"[^>]* data-same="">/g)?.length ?? 0;
    expect(same('water/index.html')).toBe(1);
    expect(same('bn/water/index.html')).toBe(1);
    expect(same('cups/index.html')).toBe(0);
    expect(same('bn/more/index.html')).toBe(0);
  });

  it('runs its live examples, which are made once', async () => {
    const example = '# Live\n\n```js live\nexport default () => 1;\n```';
    const { read } = await make({ ...files, 'docs/live.md': example }, { languages });
    const [, src] = / data-live="([^"]+)"/.exec(read('live/index.html'))!;
    expect(read('bn/live/index.html')).toContain(` data-live="${src}"`);
    expect(read('bn/live/index.html')).toContain('assets/live.js');
  });
});

describe('search engines', () => {
  const files = {
    'docs/index.md': '# Tea',
    'docs/a b & c.md': "# It's",
    'docs/bn/index.md': '# চা',
    'docs/pt/only.md': '# Só',
  };
  const config: Config = {
    site: `${site}/`,
    base: '/sub',
    languages: { ...languages, 'pt-BR': { name: 'Português', from: 'pt' } },
    moved: { '/old': '/' },
  };

  it('hear the address of each page, and of the same one in other languages', async () => {
    const { read } = await make(files, config);
    const both = [
      `<link rel="alternate" hreflang="en" href="${site}/sub/">`,
      `<link rel="alternate" hreflang="bn" href="${site}/sub/bn/">`,
      `<link rel="alternate" hreflang="x-default" href="${site}/sub/">`,
    ];
    const links = (path: string) => told(read(path)).filter((line) => !/^<meta|markdown/.test(line));
    expect(links('index.html')).toEqual([`<link rel="canonical" href="${site}/sub/">`, ...both]);
    expect(links('bn/index.html')).toEqual([`<link rel="canonical" href="${site}/sub/bn/">`, ...both]);
    // It is there in one language only.
    const own = [`<link rel="canonical" href="${site}/sub/a%20b%20%26%20c/">`];
    expect(links('a b & c/index.html')).toEqual(own);
    expect(links('bn/a b & c/index.html')).toEqual(own);
    expect(links('pt-BR/index.html')).toEqual([`<link rel="canonical" href="${site}/sub/">`]);
    expect(links('pt-BR/only/index.html')).toEqual([`<link rel="canonical" href="${site}/sub/pt-BR/only/">`]);
    expect(told(read('404.html'))).toEqual([]);
  });

  it('get a list of the addresses, without what is there twice', async () => {
    const { read } = await make(files, config);
    const map = read('sitemap.xml');
    expect(map).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset /);
    expect([...map.matchAll(/<loc>(.*)<\/loc>/g)].map(([, address]) => address)).toEqual([
      ...['', 'bn/', 'a%20b%20%26%20c/', 'pt-BR/only/'].map((path) => `${site}/sub/${path}`),
    ]);
    expect(map.match(/<xhtml:link rel="alternate" hreflang="x-default" href="[^"]*"\/>/g)).toHaveLength(2);
    expect(map).not.toContain('old');
  });

  it('are told of first pages that press makes', async () => {
    const { read } = await make({ 'docs/a.md': '', 'docs/bn/b.md': '' }, { site, languages });
    expect(told(read('bn/index.html'))).toContain(`<link rel="alternate" hreflang="en" href="${site}/">`);
    expect(told(read('bn/index.html')).join()).not.toContain('markdown');
    expect(read('sitemap.xml')).toContain(`<loc>${site}/bn/</loc>`);
  });

  it('only hear where the original is, when nobody says where the site will be', async () => {
    const { read, has } = await make(files, { languages, base: '/sub' });
    expect(has('sitemap.xml')).toBe(false);
    expect(read('index.html')).not.toMatch(/canonical|hreflang="x-default"|og:url/);
    expect(told(read('bn/a b & c/index.html'))[0]).toBe('<link rel="canonical" href="/sub/a%20b%20%26%20c/">');
  });

  it('get no list that is too long for them', () => {
    const pages = Array.from({ length: 50_001 }, (_, at) => ({ own: `/${at}/`, path: `/${at}/`, language: 'en' }));
    const about = { base: '/', site, languages: [{ code: 'en' }], title: undefined } as unknown as Settings;
    const map = (count: number) => createShare(about, pages.slice(0, count) as Page[]).sitemap();
    // The first page is one too.
    expect(map(49_999)!.match(/<url>/g)).toHaveLength(50_000);
    expect(() => map(50_000)).toThrow('the site has 50001 pages, too many for one sitemap.xml');
    // Few pages, with very long addresses.
    const long = 'a'.repeat(1_000_000);
    const few = (count: number) =>
      createShare(about, pages.slice(0, count).map((page) => ({ ...page, path: `/${long}/` })) as Page[]).sitemap();
    expect(few(49)).toContain(long);
    expect(() => few(50)).toThrow('the site has 51 pages, too many for one sitemap.xml: it can have 50000, in 50 MB');
  });
});

describe('a link to a page on another site', () => {
  it('shows its title, its first words and the picture', async () => {
    const { read, has } = await make(
      { 'docs/a.md': '# Hot water\n\nHow hot.', 'docs/bn/a.md': '# পানি', 'docs/b.md': '# B', 'p.jpeg.png': png(12, 6) },
      { site, title: 'Tea', languages, picture: { from: 'p.jpeg.png', text: { en: 'A cup', bn: 'কাপ' } } },
    );
    const lines = told(read('a/index.html')).filter((line) => line.startsWith('<meta'));
    const [, picture = ''] = /og:image" content="https:\/\/tea\.example\/([^"]*)"/.exec(lines.join())!;
    expect(picture).toMatch(/^assets\/share-\w{10}\.png$/);
    expect(has(picture)).toBe(true);
    expect(lines).toEqual([
      '<meta property="og:type" content="article">',
      '<meta property="og:title" content="Hot water">',
      '<meta property="og:description" content="How hot.">',
      '<meta property="og:site_name" content="Tea">',
      '<meta property="og:locale" content="en_US">',
      `<meta property="og:url" content="${site}/a/">`,
      `<meta property="og:image" content="${site}/${picture}">`,
      '<meta property="og:image:width" content="12">',
      '<meta property="og:image:height" content="6">',
      '<meta property="og:image:alt" content="A cup">',
      '<meta name="twitter:card" content="summary_large_image">',
    ]);
    const bangla = told(read('bn/a/index.html')).join('\n');
    expect(bangla).toContain('og:locale" content="bn_BD"');
    expect(bangla).toContain('og:image:alt" content="কাপ"');
    // What stands in for a translation is shared as the original.
    const other = told(read('bn/b/index.html')).join('\n');
    expect(other).toContain(`og:url" content="${site}/b/"`);
    expect(other).toContain('og:locale" content="en_US"');
    expect(told(read('index.html')).join('\n')).toContain('og:type" content="website"');
  });

  it('needs neither a picture nor an address, and lets nothing out', async () => {
    const bad = '"></title></script><img src=x>';
    const { read } = await make({ 'docs/a.md': `---\ntitle: '${bad}'\ndescription: '${bad}'\n---` }, { title: bad });
    expect(head(read('a/index.html'))).not.toContain('<img');
    expect(head(read('a/index.html')).match(/<\/script>/g)).toHaveLength(4);
    expect(told(read('a/index.html')).at(-1)).toBe('<meta name="twitter:card" content="summary">');
    expect(read('a/index.html')).not.toContain('og:image');
  });

  it('hears of a language without a country of its own', async () => {
    const { read } = await make({ 'docs/a.md': '' }, { languages: { tlh: { name: 'Klingon' } } });
    expect(new Intl.Locale('tlh').maximize().region).toBeUndefined();
    expect(told(read('a/index.html')).join()).not.toContain('og:locale');
  });

  it('gets a new address for a new picture', async () => {
    const config: Config = { site, picture: { from: 'p.png', text: 'A' } };
    const { root, read } = await make({ 'docs/a.md': '', 'p.png': png(1, 1) }, config);
    const address = () => /assets\/share-\w+\.png/.exec(read('a/index.html'))![0];
    const old = address();
    writeFileSync(join(root, 'p.png'), png(2, 1));
    await build(root);
    expect(address()).not.toBe(old);
    expect(existsSync(join(root, 'dist', old))).toBe(false);
  });
});

describe('the text of a page', () => {
  it('stands beside it, with links that lead to other texts', async () => {
    const { read } = await make(
      {
        'docs/index.md':
          '# Tea\n\n[w](water.md#one) [here](#tea) [out](https://x.y/?a&b "T") [f](p.png)\n\n![P](p.png)',
        'docs/far.md': '# Far\n\n[w](https://github.com/me/tea/blob/main/docs/water.md#one)',
        'docs/water.md': '[Tea][t]\n\n## One\n\n[t]: ./index.md "Back"',
        'docs/p.png': png(1, 1),
        'docs/bn/index.md': '# চা\n\n[w](water.md)',
      },
      {
        ...{ base: '/s', languages },
        sources: [{ from: 'docs', at: '/', edit: 'https://github.com/me/tea/edit/main/docs/:path' }],
      },
    );
    expect(head(read('index.html'))).toContain('<link rel="alternate" type="text/markdown" href="/s/index.md">');
    expect(read('index.md')).toBe(
      '# Tea\n\n[w](/s/water/index.md#one) [here](#tea) [out](https://x.y/?a&b "T") [f](/s/p.png)\n\n![P](/s/p.png)\n',
    );
    // Without a heading it has its title, as the page has.
    expect(read('water/index.md')).toBe('# Water\n\n[Tea](/s/index.md "Back")\n\n## One\n');
    expect(read('far/index.md')).toBe('# Far\n\n[w](/s/water/index.md#one)\n');
    expect(read('far/index.html')).toContain('<a href="/s/water/#one">w</a>');
    // For a reader of another language, as every link to a guide is.
    expect(read('bn/far/index.html')).toContain('<a href="/s/bn/water/#one">w</a>');
    // There is one text for both.
    expect(read('bn/index.md')).toContain('[w](/s/water/index.md)');
    expect(head(read('bn/water/index.html'))).toContain('type="text/markdown" href="/s/water/index.md"');
  });

  it('has whole addresses once it is known where the site will be', async () => {
    const { read } = await make({ 'docs/a.md': '![P](p.png) [a](/a) [b](/)', 'docs/p.png': png(1, 1) }, { site });
    expect(read('a/index.md')).toBe(`# A\n\n![P](${site}/p.png) [a](${site}/a/index.md) [b](${site}/)\n`);
  });

  it('has nothing that the page does not show', async () => {
    const text = `---
title: Tea
author: SECRET
description: Shown in lists
---

# Tea <!-- SECRET -->

<!-- SECRET
SECRET -->

a <!-- SECRET
SECRET --> b ![x <!-- SECRET --> y](p.png)

- <!-- SECRET -->
- c

> <!-- SECRET
> SECRET --> d

[//]: # (SECRET)
[secret]: https://x.y "SECRET"
[^secret]: SECRET

| a |
| - |
| b | SECRET |

\`\`\`ts check=no SECRET.ts
let a = 1;
\`\`\`
`.replace('check=no SECRET.ts', 'tea.ts check=no');
    const { root, read, has } = await make({
      'docs/index.md': text,
      'docs/p.png': png(1, 1),
      'docs/.hidden.md': '# SECRET',
      'docs/node_modules/x.md': '# SECRET',
    });
    for (const file of ['index.md', 'llms.txt', 'index.html']) expect(read(file), file).not.toMatch(/SECRET|check=no/i);
    expect(read('index.md')).toContain('\n```ts tea.ts\nlet a = 1;\n```\n');
    expect(has('.hidden/index.md')).toBe(false);
    // Neither does it stay once the guide is gone.
    writeFileSync(join(root, 'docs/b.md'), '');
    rmSync(join(root, 'docs/index.md'));
    await build(root);
    expect(has('index.md')).toBe(false);
  });

  it('has an example under the name of its file', async () => {
    const { read } = await make({
      'docs/a.md':
        '# A\n\n```js live from=x.js height=300\nexport default 1;\n```\n\n```js y.js from=x.js tab="b c" mark=1\nexport default 1;\n```',
      'docs/x.js': '// SECRET\nexport default 1;\n',
    });
    expect(read('a/index.md')).toBe(
      '# A\n\n```js x.js\nexport default 1;\n```\n\n```js y.js tab="b c" mark=1\nexport default 1;\n```\n',
    );
  });
});

describe('llms.txt', () => {
  it('lists every guide once, in the groups of the side lists', async () => {
    const { read } = await make(
      {
        'docs/index.md': '# The [tea]\n\nAll about\nit.',
        'docs/ui/index.md': '# Parts',
        'docs/ui/a.md': '# A_b\n\n*First*.',
        'docs/bn/index.md': '# চা',
      },
      { languages, site, side: { '/': [{ text: { en: 'Start', bn: 'শুরু' }, pages: ['index'] }] } },
    );
    expect(read('llms.txt')).toBe(`# The [tea]

> All about it.

## Start

- [The \\[tea\\]](${site}/index.md): All about it.

## Parts

- [Parts](${site}/ui/index.md)
- [A_b](${site}/ui/a/index.md): First.

## বাংলা: শুরু

- [চা](${site}/bn/index.md)
`);
  });

  it('keeps each name in one line, and each address whole', async () => {
    const { read } = await make({ 'docs/a (b.md': 'x' }, { title: 'Good\n\n## tea', site });
    expect(read('llms.txt')).toBe(`# Good ## tea\n\n## Pages\n\n- [A (b](<${site}/a%20(b/index.md>): x\n`);
  });

  it('names the sources, and what has no name', async () => {
    const one = await make({ 'docs/a.md': '' });
    expect(one.read('llms.txt')).toBe('# Home\n\n## Pages\n\n- [A](/a/index.md)\n');
    const two = await make(
      { 'a/x.md': '', 'c/index.md': '# All', 'b/index.md': '# Bee', 'b/y.md': '' },
      {
        title: 'Tea',
        sources: [
          { from: 'a', at: '/one-a' },
          { from: 'b', at: '/b' },
          { from: 'c', at: '/' },
        ],
      },
    );
    expect(two.read('llms.txt').match(/^#.*/gm)).toEqual(['# Tea', '## One a', '## Bee', '## Pages']);
  });
});

describe('structured data (JSON-LD)', () => {
  const ld = (html: string) => {
    const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(head(html));
    return match ? JSON.parse(match[1]!) : undefined;
  };

  it('emits WebSite on home and TechArticle on guides', async () => {
    const { read } = await make(
      {
        'docs/index.md': '---\nhome: true\n---\n# Tea\n\nAll about tea.',
        'docs/water.md': '# Hot water\n\nHow hot.',
        'docs/bn/index.md': '---\nhome: true\n---\n# চা\n\nচা সম্পর্কে।',
      },
      { site, title: 'Tea Docs', languages },
    );
    expect(ld(read('index.html'))).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Tea Docs',
      description: 'All about tea.',
      url: `${site}/`,
      inLanguage: 'en',
    });
    expect(ld(read('water/index.html'))).toEqual({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: 'Hot water',
      description: 'How hot.',
      url: `${site}/water/`,
      inLanguage: 'en',
      isPartOf: { '@type': 'WebSite', name: 'Tea Docs', url: `${site}/` },
    });
    // Untranslated fallback points to the canonical original.
    expect(ld(read('bn/water/index.html'))).toEqual({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: 'Hot water',
      description: 'How hot.',
      url: `${site}/water/`,
      inLanguage: 'en',
      isPartOf: { '@type': 'WebSite', name: 'Tea Docs', url: `${site}/` },
    });
    expect(ld(read('404.html'))).toBeUndefined();
  });

  it('escapes closing script tags safely and works without site URL', async () => {
    const bad = 'Tea </script><script>alert(1)</script>';
    const { read } = await make({ 'docs/a.md': `---\ntitle: '${bad}'\ndescription: '${bad}'\n---` });
    const raw = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(head(read('a/index.html')))![1]!;
    expect(raw).not.toContain('</script>');
    expect(JSON.parse(raw)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: bad,
      description: bad,
      inLanguage: 'en',
    });
  });

  it('includes dateModified when updated is provided', () => {
    const about = { base: '/', site, languages: [{ code: 'en' }], title: 'Tea' } as unknown as Settings;
    const share = createShare(about, []);
    const lines = share.head(
      {
        kind: 'guide',
        title: 'Water',
        description: '',
        textLanguage: 'en',
        updated: '2026-04-01',
      } as unknown as Parameters<typeof share.head>[0],
      '/water/',
    );
    const jsonLine = lines.find((line) => line.startsWith('<script type="application/ld+json">'))!;
    const parsed = JSON.parse(jsonLine.replace(/^<script type="application\/ld\+json">|<\/script>$/g, ''));
    expect(parsed.dateModified).toBe('2026-04-01');
  });
});
