import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createColours } from '../src/markdown/colours.js';
import { read, render } from '../src/markdown/index.js';
import { textsFor } from '../src/theme/texts.js';

/** Draws with links left as they are. */
async function draw(text: string, language = 'en') {
  const problems: string[] = [];
  const colours = await createColours();
  const result = await render(text, {
    colours,
    texts: textsFor(language),
    link: (href) => ({ href }),
    picture: (href) => ({ href }),
    example: (line) => ({ src: `/live/${line}.js`, checked: line === 1 ? 'ui 0.1.0 <b>' : '' }),
    problem: (line, message) => problems.push(`${line} ${message}`),
  });
  return { ...result, problems, css: colours.css() };
}
const html = async (text: string, language?: string) => (await draw(text, language)).html;
const ids = (text: string) => read(text).headings.map(({ id }) => id);

describe('what a guide says about itself', () => {
  it('may be that it is a first page', async () => {
    expect(read('---\nhome: true\n---\n').home).toBe(true);
    expect(read('---\nhome: false\n---\n').home).toBe(false);
    expect((await draw('---\nhome: yes\n---\n')).problems).toEqual(['2 "home" can only be true or false']);
  });

  it('takes the title and the first paragraph, as plain text', () => {
    expect(
      read('# The `Select` &amp; *more*\n\n![x](y.png)\n\nOne **of**\na [list](x.md).\n\n## Two\n\nLater.'),
    ).toEqual({
      title: 'The Select & more',
      description: 'One of a list.',
      headings: [
        { level: 1, text: 'The Select & more', id: 'the-select--more' },
        { level: 2, text: 'Two', id: 'two' },
      ],
      sections: [
        { id: '', heading: 'The Select & more', text: 'One of a list.', names: '' },
        { id: 'two', heading: 'Two', text: 'Later.', names: '' },
      ],
      home: false,
      blocks: [],
      advice: [],
    });
  });

  it('tells apart what is only advice: headings out of order, and pictures without a description', () => {
    expect(
      read('# A\r\n\r\n> ### C\r\n\r\n![](a.png) a\r\n![ ](b.png)\r\n\r\n# B\r\n\r\n## D\r\n\r\n![x](c.png)\r\n')
        .advice,
    ).toEqual([
      [3, 'the heading "C" skips a level: "##" comes after "#", not "###"'],
      [5, 'a picture needs a description, such as ![A green leaf](a.png)'],
      [6, 'a picture needs a description, such as ![A green leaf](b.png)'],
      [8, '"B" is a second title: only one heading can have a single "#"'],
    ]);
    // The page gets a title of its own.
    expect(read('---\ntitle: T\n---\n\n## A\n\n### B\n\n## C').advice).toEqual([]);
    expect(read('---\ntitle: T\n---\n\n### B').advice).toMatchObject([[5, expect.stringContaining('skips')]]);
  });

  it('takes no paragraph out of a list, a quote or a note', () => {
    expect(read('# A\n\n- one\n\n  two\n\n> three\n\nfour').description).toBe('four');
  });

  it('has nothing to say about an empty guide', () => {
    for (const text of ['', '\n\n', '\uFEFF', '#'])
      expect(read(text)).toEqual({
        ...{ title: undefined, description: '', headings: [], home: false, blocks: [], advice: [] },
        sections: [{ id: '', heading: '', text: '', names: '' }],
      });
  });

  it('reads front matter, with Windows line ends too', () => {
    const text = '\uFEFF---\ntitle: "Tea: \\"hot\\""\ndescription: \'It\'\'s good\' # yes\ntags:\n  - a\n---\n# No\n';
    for (const each of [text, text.replaceAll('\n', '\r\n')])
      expect(read(each)).toMatchObject({ title: 'Tea: "hot"', description: "It's good" });
    expect(read('---\ntitle: Tea # hot\n---\n').title).toBe('Tea');
    expect(read('---\ntitle:\n---\n# A').title).toBe('A');
  });

  it('knows a line across the page from front matter', async () => {
    expect(await html('---\ntext\n---\n')).toBe('<hr>\n<h2 id="text">text</h2>\n');
    expect(await html('---\ntitle: x\n')).toContain('<hr>');
    expect(await html('---\ntitle: x\n---\nA')).toBe('<p>A</p>\n');
  });

  it('keeps a text between two lines across the page', async () => {
    expect(await html('---\n- one\n- two\n---\n')).toContain('one');
    expect(await html('---\n# one\n---\n')).toContain('one');
    expect(await html('---\n    one\n---\n')).toContain('one');
  });

  it('says so when a front matter value is not a text on one line', async () => {
    expect((await draw('---\ntitle: >\n  long\n---\n')).problems).toEqual(['2 write "title" as text on one line']);
    expect((await draw('---\na: 1\ndescription: [a]\n---\n')).problems).toHaveLength(1);
  });
});

describe('ids of headings', () => {
  it('are those of GitHub', () => {
    expect(
      ids('# What is `bx()`?\n# A & B\n# snake_case-1.2\n# Émile Ünal\n# **Bold** [link](x)\n# 日本語 テスト'),
    ).toEqual(['what-is-bx', 'a--b', 'snake_case-12', 'émile-ünal', 'bold-link', '日本語-テスト']);
  });

  it('keep the signs of Bangla', () => {
    expect(ids('# বাংলা লেখা\n# কী, কেন?')).toEqual(['বাংলা-লেখা', 'কী-কেন']);
    // The two ways to type ড় give one id.
    expect(ids('# বড\u09BC')).toEqual(ids('# ব\u09DC'));
  });

  it('are never the same twice', () => {
    expect(ids('# A\n# A\n# A-1\n# A\n# a-1')).toEqual(['a', 'a-1', 'a-1-1', 'a-2', 'a-1-2']);
    expect(ids('# ???\n# !!!\n# constructor\n# \\_\\_proto\\_\\_')).toEqual([
      'section',
      'section-1',
      'constructor',
      '__proto__',
    ]);
  });

  it('are on headings of both kinds, also in a quote', async () => {
    expect(await html('One\ntwo\n===\n\n> ## Three')).toBe(
      '<h1 id="one-two">One\ntwo</h1>\n<blockquote>\n<h2 id="three">Three</h2>\n</blockquote>\n',
    );
  });
});

describe('Markdown of GitHub', () => {
  it('draws notes', async () => {
    expect(await html('> [!NOTE]\n> One **two**.\n>\n> Three')).toBe(
      '<div class="note note-note" role="note">\n<p class="note-title">Note</p>\n<p>One <strong>two</strong>.</p>\n<p>Three</p>\n</div>\n',
    );
    for (const kind of ['TIP', 'important', 'Warning', 'CAUTION'])
      expect(await html(`> [!${kind}]\r\n> x`)).toContain(`note-${kind.toLowerCase()}"`);
    expect(await html('> [!TIP]\n>\n> - x')).toContain('<ul>');
  });

  it('leaves other quotes alone', async () => {
    for (const text of ['> [!NOPE]\n> x', '> [!NOTE] x', '> x\n> [!NOTE]', '- > [!NOTE]\n  > x', '> [!NOTE]'])
      expect(await html(text)).toContain('<blockquote>');
  });

  it('draws task lists', async () => {
    expect(await html('- [ ] one\n- [x] [two](y)\n  1. [X] three\n- [x]\n- [y] no')).toBe(
      `<ul>
<li><label><input type="checkbox" class="checkbox" disabled> one</label></li>
<li><label><input type="checkbox" class="checkbox" disabled checked> <a href="y">two</a></label>
<ol>
<li><label><input type="checkbox" class="checkbox" disabled checked> three</label></li>
</ol>
</li>
<li>[x]</li>
<li>[y] no</li>
</ul>
`,
    );
  });

  it('draws tables without a style in the page', async () => {
    const table = await html('| a | b |\n| :-: | --: |\n| 1 | `x \\| y` |');
    expect(table).toContain('<th class="align-center">a</th>');
    expect(table).toContain('<td class="align-right"><code>x | y</code></td>');
    expect(table).not.toContain('style=');
  });

  it('draws no heading where a table has none', async () => {
    const table = await html('|  | a |\n| :-: | --- |\n| 1 | 2 |');
    expect(table).toContain('<td class="align-center"></td>\n<th>a</th>');
    expect(table).toContain('<th>a</th>\n</tr>');
    const { markdown } = await draw('|  | a |\n| :-: | --- |\n| 1 | 2 |');
    expect(markdown).toBe('|  | a |\n| :---: | --- |\n| 1 | 2 |\n');
  });

  it('makes links of whole addresses only', async () => {
    expect(await html('See https://x.y/a_b?c=1&d. Or `https://x.y`, [https://x.y](z), <https://x.y>.')).toBe(
      '<p>See <a href="https://x.y/a_b?c=1&amp;d">https://x.y/a_b?c=1&amp;d</a>. Or <code>https://x.y</code>, <a href="z">https://x.y</a>, <a href="https://x.y">https://x.y</a>.</p>\n',
    );
    const text = 'x.com www.x.com a@b.com 1.2.3.4 ftp://x.y //x.y mailto:a@b.com javascript:x';
    expect(await html(text)).toBe(`<p>${text}</p>\n`);
    expect(ids('# See https://x.y')).toEqual(['see-httpsxy']);
  });

  it('leaves comments out', async () => {
    expect(await html('<!-- a -->\n# A\n\nOne <!-- b\nc --> two<!---->.\n\n<!--\n\n# No\n\n-->\nB\n')).toBe(
      '<h1 id="a">A</h1>\n<p>One  two.</p>\n<p>B</p>\n',
    );
    expect(await html('<!-- a --> <!-- b -->\n\nA\n<!-- c -->\nB')).toBe('<p>A</p>\n<p>B</p>\n');
    expect(await html('- a\n\n  <!-- x\n\n  y -->\n  b\n\n> <!-- x\n> y -->\n> c')).not.toMatch(/[xy]|--/);
    expect(await html('<!-- a\nb --> # C')).toBe('<h1 id="c">C</h1>\n');
    expect(read('<!-- a\n\nb -->\n# A <!-- c -->\n\n<!-- d --> Text')).toMatchObject({
      title: 'A',
      description: 'Text',
    });
  });

  it('shows comments in code, and those without an end', async () => {
    expect(await html('`<!-- a -->`\n\n```html\n<!-- b -->\n```\n\n    <!-- c -->')).toMatch(
      /a --[\s\S]*b --[\s\S]*c --/,
    );
    expect(await html('a <!-- b\n\nc')).toBe('<p>a &lt;!-- b</p>\n<p>c</p>\n');
    expect(await html('<!-- b\n\nc')).toBe('<p>&lt;!-- b</p>\n<p>c</p>\n');
    // It ends outside of the quote.
    expect(await html('> <!-- a\n\nb -->')).toContain('&lt;!-- a');
  });

  it('shows HTML as text', async () => {
    expect(await html('<b onclick="x">hi</b>\n\n<script>1</script>')).toBe(
      '<p>&lt;b onclick=&quot;x&quot;&gt;hi&lt;/b&gt;</p>\n<p>&lt;script&gt;1&lt;/script&gt;</p>\n',
    );
  });
});

describe('the texts of the theme', () => {
  it('are in the language of the guide', async () => {
    const page = await html('> [!WARNING]\n> x\n\nA[^1]\n\n| a |\n| - |\n\n[^1]: B', 'bn');
    expect(page).toContain('<p class="note-title">সতর্কতা</p>');
    expect(page).toContain('aria-label="পাদটীকা"');
    expect(page).toContain('aria-label="লেখায় ফিরে যান"');
    expect(page).toContain('<div class="table-box" tabindex="0" role="group" aria-label="ছক">\n<table>');
  });
});

describe('footnotes', () => {
  it('stand at the end, in the order of their use', async () => {
    expect(await html('A[^b] and[^a], again[^b].\n\n[^a]: First.\n[^b]: Second\n    more.\n\n    Third.\n\nEnd.')).toBe(
      `<p>A<sup><a href="#fn:1" id="fnref:1" role="doc-noteref">1</a></sup> and<sup><a href="#fn:2" id="fnref:2" role="doc-noteref">2</a></sup>, again<sup><a href="#fn:1" id="fnref:1:2" role="doc-noteref">1</a></sup>.</p>
<p>End.</p>
<section class="footnotes" role="doc-endnotes" aria-label="Footnotes">
<ol>
<li id="fn:1">
<p>Second
more.</p>
<p>Third. <a href="#fnref:1" role="doc-backlink" aria-label="Back to the text (1)">↩\uFE0E</a> <a href="#fnref:1:2" role="doc-backlink" aria-label="Back to the text (2)">↩\uFE0E</a></p>
</li>
<li id="fn:2">
<p>First. <a href="#fnref:2" role="doc-backlink" aria-label="Back to the text">↩\uFE0E</a></p>
</li>
</ol>
</section>
`,
    );
  });

  it('may hold code, or name each other', async () => {
    const page = await html('A[^1].\n\n[^1]: See[^2].\n[^2]: Back[^1].\n\n    ```js\n    x\n    ```\n');
    expect(page.match(/<li id=/g)).toHaveLength(2);
    expect(page).toContain(
      '</code></pre>\n</figure>\n<a href="#fnref:2" role="doc-backlink" aria-label="Back to the text">↩\uFE0E</a>\n</li>',
    );
  });

  it('are found in any capitals', async () => {
    const page = await html('A[^Note] B[^note]\n\n[^NOTE]: One.');
    expect(page.match(/role="doc-noteref"/g)).toHaveLength(2);
    expect(page.match(/<li /g)).toHaveLength(1);
  });

  it('are left out when nothing names them, and text when nothing explains them', async () => {
    expect(await html('A[^x] B\n\n[^y]: Never.')).toBe('<p>A[^x] B</p>\n');
    expect(await html('A[^x]\n\n[^x]: One.\n[^x]: Two.')).not.toContain('Two');
  });

  it('do not count in a title, a description or the text of a picture', async () => {
    expect(await html('![b[^1]](y)\n\n[^1]: One.')).toBe('<p><img src="y" alt="b"></p>\n');
    // A link cannot stand in a link.
    expect(await html('[a[^1]](x)\n\n[^1]: One.')).not.toContain('href="x"');
    expect(read('# A[^1]\n\nB[^1]\n\n[^1]: One.')).toMatchObject({ title: 'A', description: 'B' });
  });
});

describe('code', () => {
  it('has colours by class, for light and dark', async () => {
    const { html: page, css } = await draw('```ts\nconst a = 1; // <b>\n```');
    expect(page).toMatch(/><code class="language-ts"><span class="k-\w+-\w+">const <\/span>/);
    expect(page).toContain('&lt;b&gt;');
    expect(page).not.toContain('style=');
    for (const [, name] of page.matchAll(/class="(k-[\w-]+)"/g)) expect(css).toContain(`.${name}{color:light-dark(#`);
  });

  it('is plain in a language nobody knows', async () => {
    for (const language of ['', 'nope', 'text', 'constructor', '__proto__', '"><b>']) {
      const page = await html(`\`\`\`${language}\na < b\n\`\`\``);
      expect(page.replace(/<code class="[^"<>]*"/, '<code')).toContain('><code>a &lt; b</code></pre>\n');
    }
    expect(await html('```TSX\n<A />\n```')).toContain('class="language-tsx"');
    expect(await html('```js\n```')).toContain('><code class="language-js"></code></pre>\n');
  });

  it('has a line with its file, its language or just "Code", and a box that keys can scroll', async () => {
    expect(await html('    a < b\n', 'bn')).toBe(`<figure class="code">
<figcaption class="caption"><span>কোড</span></figcaption>
<pre dir="ltr" tabindex="0" role="group" aria-label="কোড"><code>a &lt; b</code></pre>
</figure>
`);
    expect(await html('```ts\n```')).toContain('<figcaption class="caption"><span>ts</span></figcaption>');
    expect(await html('```ts "a&\\"b"\n```')).not.toMatch(/aria-label="[^"]*"[^ >]/);
  });

  it('keeps every sign of the code', async () => {
    const code = 'const a = `x\n\n  b`;\n\n\tif (a && b) {}   \n/* one\n two */';
    const page = await html(`\`\`\`ts mark=1-3\n${code}\n\`\`\``);
    const text = page
      .replace(/<figcaption.*?>.*<\/figcaption>\n/, '')
      .replace(/<[^>]*>/g, '')
      .replaceAll('&amp;', '&');
    expect(text.trim()).toBe(code);
  });

  it('shows the name of its file, and marked, added and removed lines', async () => {
    expect(await html('```text src/a&b.txt mark=1 add=2,4 remove=3\none\ntwo\nthree\nfour\nfive\n```')).toBe(
      `<figure class="code">
<figcaption class="caption"><span>src/a&amp;b.txt</span></figcaption>
<pre dir="ltr" tabindex="0" role="group" aria-label="src/a&amp;b.txt"><code class="language-text"><mark>one</mark>
<ins>two</ins>
<del>three</del>
<ins>four</ins>
five</code></pre>
</figure>
`,
    );
    expect(await html('```text "my file.txt"\n```')).toContain(
      '<figcaption class="caption"><span>my file.txt</span></figcaption>',
    );
  });

  it('puts neighbours with a tab together', async () => {
    const page = await html(
      '```sh tab=npm\na\n```\n\n```sh tab="pnpm 9"\nb\n```\n\n```sh\nc\n```\n\n```sh tab=Bun\nd\n```',
    );
    expect(page.match(/<div class="code-tabs">/g)).toHaveLength(2);
    const [first, rest] = page.split('</div>\n<figure class="code">\n<figcaption class="caption"><span>sh');
    expect(first).toContain(`<div class="code-tabs">
<div role="tablist" aria-label="Choose one"><button type="button" role="tab" id="tab:1:1:name" aria-controls="tab:1:1" aria-selected="true" tabindex="0">npm</button><button type="button" role="tab" id="tab:1:2:name" aria-controls="tab:1:2" aria-selected="false" tabindex="-1">pnpm 9</button></div>
<div class="code" id="tab:1:1" data-shown>
<div class="caption"><span class="tab-name">npm</span></div>`);
    expect(first).toContain(
      '<div class="code" id="tab:1:2">\n<div class="caption"><span class="tab-name">pnpm 9</span>',
    );
    // No id is given twice.
    const ids = [...page.matchAll(/ id="([^"]*)"/g)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(rest).toContain('id="tab:2:1"');
  });

  it('are kept with what they say', () => {
    const text =
      '---\ntitle: x\n---\n\n> ```tsx live from="a b.tsx"\n> <A />\n> ```\n\n- a\n\n  ```ts check=no\n  b\n  ```';
    for (const each of [text, text.replaceAll('\n', '\r\n')])
      expect(read(each).blocks).toMatchObject([
        { line: 5, code: '<A />\n', info: { language: 'tsx', from: 'a b.tsx', check: true, live: { frame: false } } },
        { line: 11, code: 'b\n', info: { language: 'ts', check: false } },
      ]);
  });

  it('have a place for a live example above the code, which is there from the start', async () => {
    const { html: page, problems } = await draw(
      '```tsx live\na\n```\n\n```js src/a.js live height=300\nb\n```\n\n```tsx live=frame from=c.tsx\nc\n```',
    );
    expect(problems).toEqual([]);
    const [one, two, three] = page.split(/(?=<div class="code">)/);
    expect(one).toMatch(
      /^<div class="code">\n<div class="run" role="group" aria-label="Example 1" data-live="\/live\/1.js" data-failed="This example does not work\."><\/div>\n<div class="caption"><span class="sr-only">tsx<\/span><span class="checked"><svg.*<\/svg>Checked with ui 0\.1\.0 &lt;b&gt;<\/span><\/div>\n<pre/,
    );
    expect(two).toContain(
      'aria-label="Example 2" data-live="/live/5.js" data-failed="This example does not work." data-height="300"></div>\n<div class="caption"><span>src/a.js</span></div>',
    );
    expect(three).toContain(
      'aria-label="Example 3" data-live="/live/9.js" data-failed="This example does not work." data-frame="Device|Phone|Tablet|Laptop" data-device=""></div>\n<div class="caption"><span>c.tsx</span></div>',
    );
  });

  it.each([
    ['mark=5', '3 "mark=5" names a line that is not there'],
    ['mark=0', '3 "mark=0" names a line that is not there'],
    ['add=2-1', '3 "add=2-1" names a line that is not there'],
    ['mark=1-99999999999', '3 "mark=1-99999999999" names a line that is not there'],
    ['mark=x', '3 "mark=x" must be lines, such as 1,3-5'],
    ['makr=1', '3 there is no "makr" for code'],
    ['{1,3}', '3 there is no "{1,3}" for code'],
    ['a.ts b.ts', '3 there is no "b.ts" for code'],
    ['live=yes', '3 "live" can only be "live", "live=frame" or "live=only"'],
    ['live height=tall', '3 "height" must be a number'],
    ['check=yes', '3 "check" can only be "check=no"'],
    ['from=', '3 "from" must name a file'],
  ])('says what is wrong with %s', async (words, message) => {
    expect((await draw(`A\n\n\`\`\`sh live\n\`\`\``)).problems).toEqual(['3 "live" works with tsx, ts, jsx and js']);
    expect((await draw(`A\n\n\`\`\`ts ${words}\na\nb\n\`\`\``)).problems[0]).toContain(message);
  });
});

describe('the text of a page, written again', () => {
  const own = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  it.each([
    ['a guide with everything', own('site/guide/start/everything.md')],
    ['the settings', own('../docs/settings.md')],
    ['the start', own('../docs/getting-started.md')],
    [
      'signs that mean something',
      String.raw`\# a \* b* \_c_ 2 * 3 * 4 snake_case \[x\](y) \!\[z] &amp;lt; \<b> 1\. a\
b \`c\` ~~d~~ a|b

1\. no list

\- none

\[ ] no task

\[^1]: no footnote

\`\` a \` b \`\` and \`\`\` \`\` \`\`\`

[a \] b](<x y.md> "it's \"so\"") ![c [d] e](f(g).png)

Two lines  
of it

Underlined
===

- a

  - b
    > c
    > - d

- e

* another

1. x
2) y

| a \| b | c |
| :-: | --- |
| \`d\` | |

    code, moved in

~~~~js
\`\`\`
~~~~`.replaceAll('\\`', '`'),
    ],
  ])('gives the same page: %s', async (_, text) => {
    const first = await draw(text);
    const again = await draw(first.markdown);
    expect(again.html).toBe(first.html);
    expect(again.markdown).toBe(first.markdown);
  });

  it.each([
    ['a star that starts a line', '\\* Prices\n\\* without tax\n\n- \\* a\n\nb\n<!-- x --> 1\\. c'],
    ['a link after a comment', '<!-- note --> [l](/a)\n\n- <!-- c --> [l](m)\n\n> [!NOTE]\n>  [l](m)'],
    ['a list after another', '- a\n\n<!-- x -->\n\n- b\n\n<!-- x -->\n\n- c\n\n1. d\n\n<!-- x -->\n\n1. e'],
    ['many backticks in code that is moved in', '    a\n    ````\n    `````\n    b'],
    ['signs of a code block in one that is moved in', ' ```\n    ```\n'],
    ['a list item that only has a comment', '- a\n  - <!-- x -->\n  - b\n\n1. c\n   1. <!-- x -->'],
    ['a footnote before a colon', '[^1]:\n> b\n[^1]: c'],
    ['a list with a line in it', '* ---\n- ---\n\n> ---'],
    ['words with only a comment between them', '**a**<!-- -->**b** `c`<!-- -->`d` ~~e~~<!-- -->~~f~~ *g*<!-- -->**h**'],
    ['an underlined heading of several lines', 'a\\\n*b*\n\\# c\n===\n\n\\[d]: e\nf\n---\n\n- g\n  h\n  ---'],
  ])('keeps %s', async (_, text) => {
    const first = await draw(text);
    // Spaces at the start of a line are not shown.
    const shown = (html: string) => html.replace(/(>|\n) +/g, '$1');
    expect(shown((await draw(first.markdown)).html)).toBe(shown(first.html));
  });

  it('keeps an underlined heading with a | from being a table', async () => {
    expect((await draw('a\n|\n-')).markdown).toBe('## a |\n');
  });

  it('keeps a link after a space that never breaks, which nobody sees there', async () => {
    expect((await draw('&nbsp;[l](m)')).markdown).toBe('[l](m)\n');
    expect((await draw('&nbsp;\\[ ] a')).markdown).toBe('\\[ ] a\n');
  });
});

describe('a theme for code of your own', () => {
  const themeOf = (comment: string, ink: string) => ({
    name: 'The same name',
    colors: { 'editor.foreground': ink },
    tokenColors: [{ scope: ['comment'], settings: { foreground: comment, fontStyle: 'italic' } }],
  });
  it('gives the same colours on a slow computer', async () => {
    const colours = await createColours();
    await colours.load('css');
    const code = '@theme { --radius-control: 6px; --color-primary: #7c2d92; }';
    const lines = colours.lines(code, 'css');
    let now = Date.now();
    // An hour goes by between two looks at the clock.
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 3_600_000));
    expect(colours.lines(code, 'css')).toEqual(lines);
    clock.mockRestore();
  });

  it('gives its colours, for light and for dark', async () => {
    const colours = await createColours({ light: themeOf('#112233', '#000000'), dark: themeOf('#445566', '#ffffff') });
    await colours.load('js');
    expect(colours.lines('tea; // green', 'js')).toEqual([
      [
        { text: 'tea; ', name: '' },
        { text: '// green', name: 'k-112233-445566-1' },
      ],
    ]);
    expect(colours.css()).toBe('.k-112233-445566-1{color:light-dark(#112233,#445566);font-style:italic}');
    // Those of the other sites of the same run stay as they are.
    const usual = await createColours();
    await usual.load('js');
    expect(usual.lines('// green', 'js')[0]![0]!.name).toBe('k-59636e-9198a1');
  });
});

describe('markdown hook', () => {
  it('configures a separate markdown-it instance and leaves the default unchanged', async () => {
    const colours = await createColours();
    const calls = { count: 0 };
    const plugin = (md: Parameters<NonNullable<Parameters<typeof render>[1]['markdown']>>[0]) => {
      calls.count++;
      md.core.ruler.push(
        'mark-tea',
        (state: { tokens: { children?: { type: string; content: string }[] | null }[] }) => {
          for (const token of state.tokens)
            for (const child of token.children ?? [])
              if (child.type === 'text') child.content = child.content.replaceAll('tea', 'matcha');
        },
      );
    };
    const options = {
      colours,
      texts: textsFor('en'),
      link: (href: string) => ({ href }),
      picture: (href: string) => ({ href }),
      example: () => ({ src: '', checked: '' }),
      problem: () => {},
    };
    expect((await render('Drink tea.', { ...options, markdown: plugin })).html).toBe('<p>Drink matcha.</p>\n');
    expect((await render('More tea.', { ...options, markdown: plugin })).html).toBe('<p>More matcha.</p>\n');
    expect(calls.count).toBe(1);
    expect(read('Drink tea.', plugin).description).toBe('Drink matcha.');
    expect((await render('Drink tea.', options)).html).toBe('<p>Drink tea.</p>\n');
  });
});
