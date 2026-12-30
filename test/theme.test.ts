import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from '@brishstack/css';
import { createComponent } from '@brishstack/js';
import { renderToString } from '@brishstack/web/server';
import { describe, expect, it } from 'vitest';
import { build } from '../src/build/index.js';
import { findClasses } from '../src/build/style.js';
import type { Config } from '../src/index.js';
import { parts, type View } from '../src/theme/index.js';
import { english, textsFor } from '../src/theme/texts.js';
import { folder, settings } from './folder.js';

type Files = Record<string, string>;

/** Builds a site, and gives a way to read its files. */
async function make(files: Files, config: Config = {}) {
  const root = folder({ 'press.config.js': settings(config), ...files });
  await build(root);
  const read = (path: string) => readFileSync(join(root, 'dist', path), 'utf8');
  return { root, read, has: (path: string) => existsSync(join(root, 'dist', path)) };
}
/** The part of a page with this start tag, up to the next end tag of its kind. */
const part = (html: string, start: string, tag: string) => {
  const at = html.indexOf(start);
  return at < 0 ? '' : html.slice(at, html.indexOf(`</${tag}>`, at));
};
const side = (html: string) => part(html, '<nav class="side', 'nav');
/** The links in some HTML: their text, where they lead, and whether it is here. */
const links = (html: string) =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attributes = '', text = '']) => {
    const [, href] = / href="([^"]*)"/.exec(attributes) ?? [];
    const [, current] = / aria-current="([^"]*)"/.exec(attributes) ?? [];
    return [text.replace(/<[^>]*>/g, ''), href, ...(current ? [current] : [])].join(' ');
  });

describe('a long side list', () => {
  const files = Object.fromEntries(
    ['cups', 'pots'].flatMap((name) =>
      Array.from({ length: 21 }, (_, at) => [`docs/${name}/${at}.md`, `# ${name} ${at}`]),
    ),
  );
  const counts = (html: string) => [...side(html).matchAll(/class="count"[^>]*>([^<]*)/g)].map(([, count]) => count);

  it('says how many pages each group has, and has a field to find one', async () => {
    const { read } = await make({ 'docs/index.md': '# Tea', ...files });
    const html = side(read('pots/3/index.html'));
    expect(counts(html)).toEqual(['21', '21']);
    expect(html).toContain('placeholder="Find a page"');
    // All are in sight: no group folds.
    expect(links(html)).toHaveLength(43);
    expect(html.match(/<details/g)).toHaveLength(1);
  });

  it('has neither with 40 pages or less', async () => {
    const { read } = await make(Object.fromEntries(Object.entries(files).slice(2)));
    expect(counts(side(read('pots/3/index.html')))).toEqual([]);
    expect(side(read('pots/3/index.html'))).not.toContain('<input');
  });
});

describe('the list of sections on a phone', () => {
  it('stands before the text, when there are sections', async () => {
    const { read } = await make({ 'docs/a.md': '# A\n\n## One & two\n\n### Three', 'docs/b.md': '# B' });
    const html = read('a/index.html');
    expect(links(part(html, '<nav class="contents-menu', 'nav'))).toEqual(['One &amp; two #one--two', 'Three #three']);
    expect(html.indexOf('contents-menu')).toBeLessThan(html.indexOf('<main'));
    expect(read('b/index.html')).not.toContain('contents-menu');
  });
});

describe('when a guide was changed', () => {
  const git = (root: string, date: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@b.c', '-c', 'commit.gpgsign=false', ...args], {
      cwd: root,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: 'pipe',
    });
  const config: Config = {
    updated: true,
    languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
  };

  it('is told from git, in the words of the language', async () => {
    const root = folder({
      ...{ 'press.config.js': settings(config), 'docs/a.md': '# A', 'docs/b.md': '# B' },
      ...{ 'docs/bn/a.md': '# ক', 'docs/চা.md': '# চা' },
    });
    git(root, '2026-01-02T12:00:00Z', 'init', '-q');
    git(root, '2026-01-02T12:00:00Z', 'add', 'docs');
    git(root, '2026-01-02T12:00:00Z', 'commit', '-qm', 'one');
    writeFileSync(join(root, 'docs/a.md'), '# A\n\nMore.');
    git(root, '2026-03-04T12:00:00Z', 'commit', '-qam', 'two');
    writeFileSync(join(root, 'docs/new.md'), '# New');
    await build(root);
    const read = (path: string) => readFileSync(join(root, 'dist', path, 'index.html'), 'utf8');
    expect(read('a')).toContain('Last updated: <time datetime="2026-03-04">March 4, 2026</time>');
    expect(read('b')).toContain('<time datetime="2026-01-02">');
    expect(read('চা')).toContain('<time datetime="2026-01-02">');
    expect(read('bn/a')).toMatch(/সর্বশেষ পরিবর্তন: <time datetime="2026-01-02">২ জানুয়ারি/);
    expect(read('new')).not.toContain('<time');
  });

  it('is not told outside of git, nor unless it is asked for', async () => {
    const { read } = await make({ 'docs/a.md': '# A' }, { updated: true });
    expect(read('a/index.html')).not.toContain('<time');
    expect((await make({ 'docs/a.md': '# A' })).read('a/index.html')).not.toContain('Last updated');
  });
});

describe('the side list', () => {
  const files = {
    'docs/index.md': '# Tea',
    'docs/ui/select.md': '# Select',
    'docs/ui/checkbox.md': '# Checkbox',
    // What is left of its folder is one page: no name above it.
    'docs/ui/z.md': '# Z',
    'docs/water.md': '# Water',
    'docs/cups/README.md': '# All cups',
    'docs/cups/small.md': '# Small',
    'docs/pots/big.md': '# Big',
    'docs/pots/old/tin.md': '# Tin',
  };
  const config: Config = { side: { '/ui': [{ text: 'Forms & more', pages: ['checkbox', 'select'] }] } };

  it('has the groups of the settings, then the folders', async () => {
    const { read } = await make(files, config);
    const list = side(read('ui/select/index.html'));
    expect(list.match(/<p [^>]*>[^<]*/g)?.map((each) => each.replace(/<.*>/, ''))).toEqual([
      'Forms &amp; more',
      'All cups',
      'Pots',
    ]);
    expect(links(list)).toEqual([
      'Checkbox /ui/checkbox/',
      'Select /ui/select/ page',
      'Tea /',
      'Z /ui/z/',
      'Water /water/',
      'All cups /cups/',
      'Small /cups/small/',
      'Big /pots/big/',
      'Tin /pots/old/tin/',
    ]);
    // What the closed menu of a phone says.
    expect(list).toMatch(/<summary[\s\S]*>Menu: <\/span>Forms &amp; more, Select<\/span>/);
  });

  it('gives the pages before and after, in its own order', async () => {
    const { read } = await make(files, config);
    const pager = (path: string) => links(part(read(path), '<nav class="mt-9', 'nav'));
    expect(pager('ui/select/index.html')).toEqual(['BeforeCheckbox /ui/checkbox/', 'NextTea /']);
    expect(pager('ui/checkbox/index.html')).toEqual(['NextSelect /ui/select/']);
    expect(pager('pots/old/tin/index.html')).toEqual(['BeforeBig /pots/big/']);
  });

  it('shows one source in one language', async () => {
    const { read } = await make(
      { 'a/index.md': '# A', 'a/bn/index.md': '# ক', 'b/one.md': '# One', 'b/two.md': '# Two' },
      {
        sources: [
          { from: 'a', at: '/' },
          { from: 'b', at: '/b' },
        ],
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
      },
    );
    expect(links(side(read('b/one/index.html')))).toEqual(['One /b/one/ page', 'Two /b/two/']);
    expect(links(side(read('bn/index.html')))).toEqual(['ক /bn/ page']);
    expect(read('index.html')).not.toContain('rel="next"');
  });
});

describe('the links at the top', () => {
  const files = { 'docs/index.md': '', 'docs/ui/index.md': '', 'docs/ui/a.md': '', 'docs/uix.md': '' };
  const nav = [
    { text: 'Home', to: '/' },
    { text: 'Parts', to: '/ui' },
    { text: 'A', to: '/ui/a#a' },
    { text: 'Code', to: 'https://x.y/?a&b' },
  ];
  const top = (html: string) => links(part(html, '<nav class="hidden lg:block"', 'nav'));

  it('mark the one nearest to the page', async () => {
    const { read } = await make({ ...files, 'docs/ui/a.md': '# A', 'docs/ui/b.md': '' }, { nav, base: '/x' });
    const rest = ['Code https://x.y/?a&amp;b'];
    expect(top(read('index.html'))).toEqual(['Home /x/ page', 'Parts /x/ui/', 'A /x/ui/a/#a', ...rest]);
    expect(top(read('ui/index.html'))[1]).toBe('Parts /x/ui/ page');
    expect(top(read('ui/b/index.html'))[1]).toBe('Parts /x/ui/ true');
    expect(top(read('ui/a/index.html')).slice(1, 3)).toEqual(['Parts /x/ui/', 'A /x/ui/a/#a page']);
    for (const other of ['uix/index.html', '404.html']) expect(top(read(other)).join()).not.toMatch(/ (page|true)\b/);
  });

  const at = (page: string, read: (path: string) => string) =>
    top(read(page)).flatMap((link) => (/^(\S+) .* (page|true)$/.exec(link) ?? []).slice(1).join(' ') || []);

  it('mark all pages of the source that they lead into', async () => {
    const { read } = await make(
      {
        ...{ 'g/index.md': '', 'g/start.md': '', 'g/start/one.md': '', 'g/bn/index.md': '', 'g/other.md': '' },
        ...{ 'ui/button.md': '', 'ui/select.md': '', 'ui/bn/select.md': '', 'ui/deep/a.md': '' },
        ...{ 'js/index.md': '', 'js/dom.md': '', 'more/x.md': '' },
      },
      {
        sources: [
          { from: 'g', at: '/' },
          { from: 'ui', at: '/ui' },
          { from: 'js', at: '/js' },
          { from: 'more', at: '/uix' },
        ],
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
        nav: [
          { text: 'Start', to: '/start' },
          { text: 'Ui', to: '/ui/button' },
          { text: 'Js', to: '/js' },
        ],
      },
    );
    for (const [page, marked] of [
      ['ui/button', ['Ui page']],
      ['ui/select', ['Ui true']],
      ['ui/deep/a', ['Ui true']],
      ['bn/ui/button', ['Ui page']],
      ['bn/ui/select', ['Ui true']],
      ['js', ['Js page']],
      ['js/dom', ['Js true']],
      ['start', ['Start page']],
      ['start/one', ['Start true']],
      // The first page and what is beside it are in no part.
      ...['.', 'bn', 'other', 'bn/other', 'uix/x'].map((name) => [name, []] as const),
    ] as const)
      expect(at(`${page}/index.html`, read), page).toEqual(marked);
    expect(at('404.html', read)).toEqual([]);
  });

  it('mark all pages of the folder that they lead into, the nearest first', async () => {
    const { read } = await make(
      {
        'docs/index.md': '',
        'docs/top.md': '',
        'docs/a/one.md': '',
        'docs/a/two.md': '',
        'docs/a/in/x.md': '',
        'docs/a/three.md': '',
      },
      {
        nav: [
          { text: 'One', to: '/a/one' },
          { text: 'Two', to: '/a/two' },
          { text: 'Deep', to: '/a/in/x' },
        ],
      },
    );
    expect(at('a/one/index.html', read)).toEqual(['One page']);
    expect(at('a/two/index.html', read)).toEqual(['Two page']);
    expect(at('a/in/x/index.html', read)).toEqual(['Deep page']);
    // All three lead beside it: the first one.
    expect(at('a/three/index.html', read)).toEqual(['One true']);
    expect(at('top/index.html', read)).toEqual([]);
  });

  it('mark the one that is above a page before one beside it', async () => {
    const { read } = await make(files, {
      nav: [
        { text: 'A', to: '/ui/a' },
        { text: 'Parts', to: '/ui' },
      ],
    });
    expect(at('ui/index.html', read)).toEqual(['Parts page']);
    const more = await make({ ...files, 'docs/ui/b.md': '' }, { nav: [{ text: 'A', to: '/ui/a' }, nav[1]!] });
    expect(at('ui/b/index.html', more.read)).toEqual(['Parts true']);
  });

  it('are in the menu too', async () => {
    const { read } = await make({ ...files, 'docs/ui/a.md': '# A' }, { nav });
    expect(links(side(read('index.html')))).toContain('Parts /ui/');
    expect(links(side(read('404.html')))).toHaveLength(4);
  });

  it('keep a section in another language only where that page has it', async () => {
    const { read } = await make(
      { 'docs/a.md': '## Water\n\n## Tea', 'docs/bn/a.md': '## পানি\n\n## Tea' },
      {
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
        nav: ['?x#water', '#tea', '#top'].map((rest) => ({ text: 'A', to: `/a${rest}` })),
      },
    );
    const to = (page: string) => top(read(page)).map((link) => link.split(' ')[1]);
    expect(to('a/index.html')).toEqual(['/a/?x#water', '/a/#tea', '/a/#top']);
    expect(to('bn/a/index.html')).toEqual(['/bn/a/?x', '/bn/a/#tea', '/bn/a/#top']);
  });

  it('must lead somewhere', async () => {
    await expect(make(files, { nav: [{ text: 'A', to: '/nope' }] })).rejects.toThrow(
      'press.config.js "nav[0].to": there is no page at /nope',
    );
    await expect(make(files, { nav: [{ text: 'A', to: '/ui#x' }] })).rejects.toThrow('there is no section "#x"');
  });
});

describe('languages', () => {
  const files = {
    'docs/index.md': '# Tea',
    'docs/cups/small.md': '# Small',
    'docs/water.md': '# Water',
    'docs/bn/index.md': '# চা',
    'docs/bn/cups/small.md': '# ছোট',
    'docs/bn/only.md': '# শুধু বাংলায়',
  };
  const languages: Config['languages'] = {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn', texts: { next: 'তারপর' } },
  };
  const chosen = (html: string) => links(part(html, '<details class="menu relative"', 'details'));

  it('lead to the same page, or to the first one', async () => {
    const { read } = await make(files, { languages });
    expect(chosen(read('cups/small/index.html'))).toEqual(['English /cups/small/ true', 'বাংলা /bn/cups/small/']);
    expect(chosen(read('bn/cups/small/index.html'))).toEqual(['English /cups/small/', 'বাংলা /bn/cups/small/ true']);
    // Nobody translated it, but it has its place.
    expect(chosen(read('water/index.html'))[1]).toBe('বাংলা /bn/water/');
    expect(chosen(read('bn/only/index.html'))).toEqual(['English /', 'বাংলা /bn/only/ true']);
    expect(read('water/index.html')).toContain('hreflang="bn" lang="bn"');
  });

  it('are left out when there is one, or no guide in the others', async () => {
    expect((await make({ 'docs/a.md': '' })).read('a/index.html')).not.toContain('hreflang');
    const { read, has } = await make({ 'docs/a.md': '', 'docs/bn/x.txt': '' }, { languages });
    expect(read('a/index.html')).not.toContain('hreflang');
    expect(has('bn/index.html')).toBe(false);
  });

  it('have the texts of the theme, of the settings, and of the links', async () => {
    const { read } = await make(files, {
      languages,
      side: { '/cups': [{ text: { en: 'Cups', bn: 'কাপ' }, pages: ['small'] }] },
      nav: [
        { text: { en: 'Cups', bn: 'কাপ' }, to: '/cups/small' },
        { text: 'Water', to: '/water' },
      ],
    });
    const page = read('bn/cups/small/index.html');
    for (const text of ['মূল লেখায় যান', 'তারপর', 'মেনু: </span>কাপ, ছোট']) expect(page).toContain(text);
    expect(page).not.toContain('Next');
    // To the Bangla page where there is one.
    expect(links(part(page, '<nav class="hidden lg:block"', 'nav'))).toEqual([
      'কাপ /bn/cups/small/ page',
      'Water /bn/water/',
    ]);
  });

  it('that press does not know are in English, but for what the settings say', () => {
    expect(textsFor('bn-BD').note).toBe('মনে রাখুন');
    expect(textsFor('fr', { note: 'Note !' })).toEqual({ ...english, note: 'Note !' });
  });

  it('have every text of the theme in Bangla', () => {
    // Not translated yet.
    const { find: _find, findNone: _findNone, oneKey: _oneKey, ...texts } = textsFor('bn');
    for (const [name, text] of Object.entries(texts)) expect(text, name).toMatch(/[\u0980-\u09FF]/);
  });
});

describe('the first page', () => {
  const home = (html: string) => part(html, '<div class="guide home">', 'main');

  it('is the guide itself, larger, when it says so', async () => {
    const text = '---\nhome: true\n---\n# Build\n\nPick.\n\n[Start](a.md)\n\nSee [a](a.md).\n\n- [Do](a.md) `@x/a`\n';
    const { read } = await make({ 'docs/index.md': text, 'docs/a.md': '# A' });
    expect(home(read('index.html'))).toContain('<h1 id="build">Build</h1>');
    expect(home(read('index.html'))).toContain('<li><a href="/a/">Do</a> <code>@x/a</code></li>');
    // A link alone is the thing to do.
    expect(home(read('index.html'))).toContain('<p class="action"><a href="/a/">Start</a></p>\n<p>See');
    expect(read('index.html')).not.toContain('rel="next"');
    expect(home(read('a/index.html'))).toBe('');
  });

  it('has buttons only for links that stand alone in the page itself', async () => {
    const text =
      '---\nhome: true\n---\n[A](a.md)\n\n- [B](a.md)\n\n- [C](a.md)\n\n> [D](a.md)\n\nx[^1]\n\n[^1]: [E](a.md)\n\n    f';
    const { read } = await make({ 'docs/index.md': text, 'docs/a.md': '' });
    expect(read('index.html').match(/<p class="action">.*/g)).toEqual(['<p class="action"><a href="/a/">A</a></p>']);
  });

  it('is made from the groups when there is no guide for it', async () => {
    const { read } = await make(
      { 'docs/a.md': '# <A>', 'docs/b/c.md': '# C', 'docs/b/d.md': '[x](/)' },
      { title: 'Tea' },
    );
    const page = home(read('index.html'));
    expect(page).toContain('<h1>Tea</h1>');
    expect(page).toContain('<h2>B</h2>');
    expect(links(page)).toEqual(['Start reading /a/', '&lt;A&gt; /a/', 'C /b/c/', 'D /b/d/']);
    expect(read('index.html')).toContain('<title>Tea</title>');
  });

  it('names the sources when there are several, in every language', async () => {
    const { read } = await make(
      { 'u/index.md': '# The parts', 'j/b.md': '# B', 'j/bn/b.md': '# খ' },
      {
        sources: [
          { from: 'u', at: '/ui' },
          { from: 'j', at: '/js' },
        ],
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
      },
    );
    expect(links(home(read('index.html')))).toEqual(['Start reading /ui/', 'The parts /ui/', 'Js /js/b/']);
    expect(home(read('index.html'))).toContain('<code>/ui</code>');
    expect(links(home(read('bn/index.html')))).toEqual([...['পড়া শুরু করুন /bn/ui/', 'The parts /bn/ui/', 'Js /bn/js/b/']]);
    expect(home(read('bn/index.html'))).toContain('<a href="/bn/ui/"><bdi lang="en">The parts</bdi></a>');
  });

  it('is there when all guides are in another language', async () => {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
    const { read } = await make({ 'docs/bn/a.md': '# ক' }, { languages });
    expect(links(home(read('index.html')))).toContain('ক /bn/a/');
  });

  it('can be linked to, but has no sections', async () => {
    await expect(make({ 'docs/a.md': '[x](/#y)' })).rejects.toThrow('there is no page at /');
  });
});

describe('the other pages', () => {
  it('the one for a wrong address speaks the first language', async () => {
    const { read } = await make({ 'docs/a.md': '' }, { base: '/x', languages: { bn: { name: 'বাংলা' } } });
    expect(read('404.html')).toContain('<html lang="bn" dir="ltr" data-spaced>');
    expect(read('404.html')).toContain('<h1>পাতাটি পাওয়া যায়নি</h1>');
    expect(read('404.html')).toContain('<a href="/x/">প্রথম পাতায় যান</a>');
  });

  it('the one for a wrong address speaks each language of the site, once', async () => {
    const { read } = await make(
      { 'docs/a.md': '', 'docs/bn/a.md': '', 'docs/de/a.md': '', 'docs/ar/a.md': '' },
      {
        languages: {
          en: { name: 'English' },
          bn: { name: 'বাংলা', from: 'bn' },
          // Its texts are those in English.
          de: { name: 'Deutsch', from: 'de' },
          ar: { name: 'العربية', from: 'ar', texts: { missing: 'غير موجودة' } },
        },
      },
    );
    const page = part(read('404.html'), '<main', 'main');
    expect(page.match(/<h[12]>[^<]*/g)).toEqual([...['<h1>Page not found', '<h2>পাতাটি পাওয়া যায়নি', '<h2>غير موجودة']]);
    expect(page).toContain('<div lang="bn" dir="ltr">');
    expect(page).toContain('<div lang="ar" dir="rtl">');
    expect(links(page)).toEqual(['To the first page /', 'প্রথম পাতায় যান /bn/', 'To the first page /ar/']);
  });

  it('the one for an address that moved speaks the language of the new one', async () => {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
    const { read } = await make({ 'docs/a.md': '', 'docs/bn/a.md': '# ক' }, { languages, moved: { '/old': '/bn/a' } });
    expect(read('old/index.html')).toContain('<html lang="bn"');
    expect(read('old/index.html')).toContain('<h1>এই পাতার ঠিকানা বদলেছে</h1>');
  });
});

describe('a guide', () => {
  it('has a list of its headings, and a link to change it', async () => {
    const { read } = await make(
      { 'docs/a b.md': '# A\n\n## One & two\n\n### ছোট\n\n#### Deep' },
      { sources: [{ from: 'docs', at: '/', edit: 'https://x.y/edit/main/$&/:path' }] },
    );
    const aside = part(read('a b/index.html'), '<aside', 'aside');
    expect(links(aside)).toEqual([
      'One &amp; two #one--two',
      `ছোট #${encodeURIComponent('ছোট')}`,
      'Edit this page https://x.y/edit/main/$&amp;/a%20b.md',
    ]);
  });

  it('keeps texts as texts, wherever they stand', async () => {
    const bad = '"><img src=x onerror=alert(1)></title></script>{{x}}';
    const { read } = await make(
      {
        'docs/index.md': `---\ntitle: '${bad}'\ndescription: '${bad}'\n---\n\n## \\"><img src=x>\n\n\`\`\`ts tab="${bad.replaceAll('"', "'")}"\n\`\`\``,
        'docs/b.md': `---\ntitle: '${bad}'\n---`,
      },
      {
        title: bad,
        nav: [{ text: bad, to: '/b' }],
        side: { '/': [{ text: bad, pages: ['index', 'b'] }] },
        languages: {
          en: { name: bad, texts: Object.fromEntries(Object.keys(english).map((name) => [name, bad])) },
        },
      },
    );
    for (const file of ['index.html', 'b/index.html', '404.html']) {
      expect(read(file), file).not.toContain('<img');
      expect(read(file).match(/<\/title>/g)).toHaveLength(1);
      expect(read(file).match(/<\/script>/g)).toHaveLength(file === '404.html' ? 3 : 4);
      // Outside the quotes of its values, no tag has a listener.
      for (const [tag] of read(file).matchAll(/<[a-z][^<>]*>/g))
        expect(tag.replace(/"[^"]*"/g, '')).not.toMatch(/\son\w+\s*=/);
    }
  });

  it('has no marks for a browser to take it over, and no inline styles', async () => {
    const { read } = await make({ 'docs/index.md': '# A\n\n`<p data-hk="1" data-ht>` and <!-- x --> data-hk="2"' });
    expect(read('index.html')).toContain('<code>&lt;p data-hk=&quot;1&quot; data-ht&gt;</code>');
    expect(read('index.html').replace(/<code>.*?<\/code>/g, '')).not.toMatch(/<[^>]* (data-hk="|data-ht>|style=)|<!--/);
  });
});

describe('the look', () => {
  it('enables MPA view transitions only when reduced motion is not preferred', async () => {
    const { read } = await make({ 'docs/a.md': '# A' });
    const css = read('assets/press.css');
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*auto;?\s*\}\s*\}/,
    );
  });

  it('has the classes of the theme and the values of the user, theirs last', async () => {
    const { read } = await make(
      {
        'docs/a.md': '',
        'theme.css':
          '@import "@brishstack/css";\n@import "@brishstack/ui/theme.css";\n@theme { --color-primary: #7c2d92; }\n@theme dark { --color-primary: #e0b0ff; }\n.guide h1 { color: var(--color-primary) }',
      },
      { theme: './theme.css' },
    );
    const css = read('assets/press.css');
    expect(css).toContain('--color-primary:#7c2d92');
    expect(css.lastIndexOf('--color-primary:#e0b0ff')).toBeGreaterThan(css.indexOf('--color-canvas:'));
    expect(css).toContain('.guide h1 { color: var(--color-primary) }');
    expect(css).toContain('grid-template-columns:16rem');
    expect(css).not.toContain('@import');
  });

  it('lets the user change the dark values for a dark device too', async () => {
    const css = '@theme (prefers-color-scheme: dark) { --color-primary: #e0b0ff; }';
    const { read } = await make({ 'docs/a.md': '', 'theme.css': css }, { theme: 'theme.css' });
    const style = read('assets/press.css');
    const at = style.indexOf('--color-primary:#e0b0ff');
    const media = style.lastIndexOf('@media screen and (prefers-color-scheme: dark)', at);
    expect(media).toBeGreaterThan(-1);
    // Not for a reader who chose light.
    expect(style.slice(media, at)).toContain(':not(.light');
  });

  it('keeps every dark value from paper, also those of the user', async () => {
    const css =
      '@theme dark { --color-primary: #e0b0ff; }\n.dark { --own: 1 }\n@media (prefers-color-scheme:dark) { a { --own: 2 } }';
    const { read } = await make({ 'docs/a.md': '', 'theme.css': css }, { theme: 'theme.css' });
    const style = read('assets/press.css');
    expect(style).toContain('@media screen{.dark { --own: 1 }}');
    expect(style.replaceAll('@media screen{.dark', '')).not.toMatch(/\.dark\s*\{/);
    expect(style).not.toMatch(/@media \(prefers-color-scheme/);
  });

  it.each([
    ['@import "./more.css";', 'names "./more.css", but there is no such file'],
    ["@import url('more.css') screen;", 'cannot import "more.css"'],
    ['@import"./more.css";', 'names "./more.css", but there is no such file'],
    ['@import/* x */"./more.css";', 'names "./more.css", but there is no such file'],
    ['@import /* " */ url( ./more.css );', 'names "./more.css", but there is no such file'],
    ['a { background: url(./a.png) }', 'names "./a.png", but there is no such file'],
    [
      '@font-face { font-family: X; src: local("X"), url("../a b.woff2") }',
      'names "../a b.woff2", but there is no such file',
    ],
    ['@utility Bad { color: red }', 'Invalid @utility "Bad"'],
  ])('refuses %s in the theme', async (css, message) => {
    const files = { 'docs/a.md': '', 'look/theme.css': css };
    await expect(make(files, { theme: 'look/theme.css' })).rejects.toThrow(`look/theme.css ${message}`);
  });

  it.each([
    'url(data:image/png;base64,AAAA)',
    `url("data:image/svg+xml,<svg fill='url(x)'/>")`,
    'url( https://x.y/a.png )',
    'url(#a)',
    "url('/a.png')",
    'url("//x.y/a.png")',
  ])('keeps %s in the theme', async (value) => {
    const css = `/* url(./no.png) */\n.x { background: ${value}; content: "url(./no.png) @import './no.css'" }`;
    const { read } = await make({ 'docs/a.md': '', 'theme.css': css }, { theme: 'theme.css' });
    expect(read('assets/press.css')).toContain(value);
  });

  it('knows the two files that press brings however they are written', async () => {
    const css = '@import"@brishstack/css";@import/**/\'@brishstack/ui/theme.css\';@import"https://x.y/f.css";';
    const { read } = await make({ 'docs/a.md': '', 'theme.css': css }, { theme: 'theme.css' });
    expect(read('assets/press.css').match(/@import[^;]*/g)).toEqual([expect.stringContaining('https://x.y/f.css')]);
  });

  it('may import from the web, and speak of imports', async () => {
    const css = '/* @import "x.css" */\n@import url("https://x.y/f.css");';
    const { read } = await make({ 'docs/a.md': '', 'theme.css': css }, { theme: 'theme.css' });
    expect(read('assets/press.css')).toMatch(/^@import url\("https:\/\/x\.y\/f\.css"\);/);
  });

  it('allows a strict Content Security Policy', async () => {
    const root = folder({ 'docs/index.md': '# A' });
    const { policy } = await build(root);
    const page = readFileSync(join(root, 'dist/index.html'), 'utf8');
    const inline = [...page.matchAll(/<script(?: type="speculationrules")?>([\s\S]*?)<\/script>/g)].map(
      ([, text]) => text!,
    );
    expect(inline).toHaveLength(2);
    const hashes = inline.map((text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`);
    expect(policy).toBe(`default-src 'self'; script-src 'self' ${hashes.join(' ')}`);
  });
});

describe('parts', () => {
  it('can be replaced from the settings, also with one of the theme inside', async () => {
    const root = folder({
      'docs/index.md': '# A <b>\n\n> [!NOTE]\n> x',
      'press.config.js': `export default { title: 'Tea', parts: {
        Header: (view) => 'Only <text> of ' + view.site,
        Pager: () => null,
      } };`,
    });
    await build(root);
    const page = readFileSync(join(root, 'dist/index.html'), 'utf8');
    expect(page).toContain('Only &lt;text&gt; of Tea');
    expect(page).not.toContain('<header');
    expect(page).toContain('<nav class="side');
  });

  /** Builds a site with this `parts`, as written in the settings. */
  const using = async (own: string) => {
    const root = folder({ 'docs/index.md': '# A', 'press.config.js': `export default { parts: { ${own} } };` });
    await build(root);
    return readFileSync(join(root, 'dist/index.html'), 'utf8');
  };

  it.each([
    ["Header: () => { throw new Error('boom'); }", '"parts.Header": boom'],
    ["Header: () => () => { throw 'boom'; }", '"parts.Header": boom'],
    ["Layout: (view) => view.parts.Side(view), Side: () => { throw new Error('boom'); }", '"parts.Side": boom'],
    ["Pager: async () => 'x'", '"parts.Pager" must give something to draw, not a promise. To draw nothing, give null'],
    ["Header: () => ['x', Promise.resolve('x')]", '"parts.Header" must give something to draw, not a promise'],
    ["Header: async () => { throw new Error('later'); }", '"parts.Header" must give something to draw, not a promise'],
    ["Header: () => ({ text: 'x' })", '"parts.Header" must give something to draw, not an object'],
    ['Header: () => {}', '"parts.Header" must give something to draw, not undefined'],
  ])('are named when they cannot be drawn: %s', async (own, message) => {
    await expect(using(own)).rejects.toThrow(`@brishstack/press: press.config.js: ${message}`);
  });

  it('may give null for nothing, or a function', async () => {
    const page = await using("Header: () => null, Pager: () => false, Missing: () => () => ['x', undefined]");
    expect(page).not.toContain('<header');
  });

  it('may write their classes in any way', async () => {
    const found = new Set<string>();
    findClasses(`<p class='a b' id=x><b\nclass=c>x</b><i class = "d&gt;e"></i>`, found);
    expect([...found]).toEqual(['a', 'b', 'c', 'd>e']);
  });

  it('draw nothing where they have nothing', () => {
    const view = { groups: [], nav: [], languages: [], headings: [], html: '', texts: english, kind: 'home' };
    for (const name of ['Side', 'Pager', 'OnThisPage'] as const)
      expect(renderToString(() => createComponent(parts[name], view as unknown as View))).toBe('');
  });
});

describe('the classes of the theme', () => {
  it('are none that css makes, as an example could bring those with it', () => {
    const own = ['press.css', 'live.css'].map((name) =>
      readFileSync(new URL(`../src/theme/${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    );
    const names = new Set(own.join('\n').match(/(?<=\.)[a-z_][\w-]*/gi));
    expect(names).toContain('caption');
    expect(compile('@import "@brishstack/css";', { candidates: names }).classes).toEqual([]);
  });
});
