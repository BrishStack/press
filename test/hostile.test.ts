import { describe, expect, it } from 'vitest';
import { createColours } from '../src/markdown/colours.js';
import { render } from '../src/markdown/index.js';
import { english } from '../src/theme/texts.js';
import { build } from '../src/build/index.js';
import { folder } from './folder.js';

const TAGS =
  'h1 h2 h3 h4 h5 h6 p a em strong s code pre span ul ol li label input table thead tbody tr th td blockquote div hr br img sup section figure figcaption mark ins del button';
const ATTRIBUTES =
  'id href class title src alt role dir type disabled checked start width height tabindex aria-label aria-controls aria-selected data-shown data-live data-failed data-frame data-device data-height';
const TAG = new RegExp(
  `<(?:/(?:${TAGS.replaceAll(' ', '|')})|(?:${TAGS.replaceAll(' ', '|')})(?: (?:${ATTRIBUTES.replaceAll(' ', '|')})(?:="[^"<>]*")?)*)>`,
  'g',
);
/** Fails when anything but our own tags and attributes stands in the HTML. */
function safe(html: string, from: string) {
  expect(html.replace(TAG, ''), from).not.toMatch(/[<>]/);
}
async function draw(text: string) {
  const { html, markdown } = await render(text, {
    colours: await createColours(),
    texts: english,
    link: (href) => ({ href }),
    picture: (href) => ({ href }),
    example: () => ({ src: '/x.js', checked: '' }),
    problem: () => {},
  });
  safe(html, text);
  return { html, markdown };
}

/** The same row of numbers each time, so that a failure can be seen again. */
function numbers(seed: number) {
  let state = seed;
  return (below: number) => {
    // `imul`: a plain product is too large to be exact, and then the row soon repeats.
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

describe('hostile Markdown', () => {
  // Between them a space, which is a piece too.
  const pieces = [
    ...'# * ** _ ` ``` ~~~ > - 1. [ ] ( ) ![ [^1] [^1]: [^2]: [a]: | --- | :-: === ~~ " \' & \\ { } x'.split(' '),
    ...[
      '```ts mark=1',
      '```ts tab="a" live',
      '```js live=frame height="3',
      '> [!NOTE]\n',
      '- [ ] ',
      '|\n|-|-|\n|',
      '[a](x "',
      '![a](',
      '# a',
    ],
    ...[
      '<b onclick="x">',
      '<script>',
      '</p>',
      '<!--',
      '-->',
      '&lt;',
      '&#60;b&#62;',
      '"><b>',
      '<javascript:x>',
      'https://x.y',
    ],
    ...[' ', '\n', '\n\n', '    ', '\t', '\r\n', '\0', '\u200D', 'বাংলা', '😀', '\uD800', 'title: x', 'constructor'],
  ];

  it('never lets a tag or an attribute out', async () => {
    const next = numbers(7);
    for (let round = 0; round < 5000; round++) {
      const text = Array.from({ length: 1 + next(40) }, () => pieces[next(pieces.length)]).join('');
      await draw(text);
    }
  }, 60_000);

  it('puts nothing in the text of a page that the page leaves out', async () => {
    const next = numbers(11);
    const more = [...pieces, '<!-- SECRET -->', '<!-- SECRET -->'];
    for (let round = 0; round < 5000; round++) {
      const text = Array.from({ length: 1 + next(30) }, () => more[next(more.length)]).join('');
      const { html, markdown } = await draw(text);
      // The words after a code block stop a build when they are not known.
      if (/^[ \t>\d.)*+-]*(?:```|~~~).*SECRET/m.test(markdown)) continue;
      if (!html.includes('SECRET')) expect(markdown, text).not.toContain('SECRET');
    }
  }, 60_000);

  it('never hangs', async () => {
    const many = 20_000;
    const texts = [
      ...[
        '[',
        '![',
        '[^',
        '[^1]',
        '*a ',
        '_a',
        '`a``',
        '<',
        '> ',
        '- ',
        '[a](',
        '\\',
        '&',
        '|',
        '~~a',
        '[!NOTE]',
        '"',
        '#',
      ],
      ...[
        '[^1]: ',
        '- [ ] ',
        '> [!NOTE]\n',
        '\n[^1]: a[^1]',
        '```ts\n',
        '```ts tab=a\n```\n',
        '# a\n',
        '# a-1\n',
        '***',
      ],
    ].map((piece) => piece.repeat(Math.ceil(many / piece.length)));
    texts.push(`a[^1]\n\n${Array.from({ length: 1500 }, (_, i) => `[^${i}]: a[^${i + 1}]`).join('\n')}`);
    texts.push(`---\n${'a: '.repeat(many)}\n---`, `---\n${'title: "'.repeat(3000)}\n---`);
    texts.push(`\`\`\`ts ${'a='.repeat(many)}\n\`\`\``, `\`\`\`ts mark=${'1,'.repeat(many)}\n\`\`\``);
    texts.push(`---\ntitle: a${' '.repeat(50_000)}b\n---`, `---\na: 1\n${' '.repeat(50_000)}a\u2028b\n---`);
    texts.push(
      ...['<!--', '<!-- ', '<!--\n', '- <!--\n', '> <!--\n', '<!-- a -->', '<!-- a -->\n'].map((each) =>
        each.repeat(6000),
      ),
    );
    // The end is outside of the list.
    texts.push(`- <!--\n${'  <!--\n'.repeat(20_000)}\n-->`, `${'a <!--\n'.repeat(6000)}-->`);
    texts.push('https://'.repeat(6000), 'https://a.b '.repeat(3000), `https://a.b/${'('.repeat(20_000)}`);
    for (const text of texts) {
      const start = performance.now();
      await draw(text);
      expect(performance.now() - start, text.slice(0, 20)).toBeLessThan(3000);
    }
  }, 120_000);
});

describe('links that run code', () => {
  it.each([
    '[a](javascript:alert)',
    '[a](JaVaScRiPt:alert)',
    '[a](<  javascript:alert>)',
    '[a](<java\tscript:alert>)',
    '[a](java&#9;script:alert)',
    '[a](java&Tab;script:alert)',
    '[a](&#x1;javascript:alert)',
    '[a](&#106;avascript&colon;alert)',
    '[a](javascript&#58;alert)',
    '[a](\\javascript:alert)',
    '[a](vbscript:x)',
    '[a](data:text/html,x)',
    '[a](file:///etc/passwd)',
    '[a](blob:x)',
    '<javascript:alert>',
    '<JAVASCRIPT:alert>',
    '[a]\n\n[a]: javascript:alert',
    '![a](javascript:alert)',
    '![a](data:image/svg+xml,x)',
    '[![a](javascript:x)](https://x.y)',
  ])('are refused: %s', async (text) => {
    const root = folder({ 'docs/index.md': `# A\n\n${text}\n` });
    await expect(build(root)).rejects.toThrow('docs/index.md:3 ');
  });
});
