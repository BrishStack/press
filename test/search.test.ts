import { describe, expect, it } from 'vitest';
import { read } from '../src/markdown/index.js';
import { makeIndex } from '../src/search/make.js';
import { fold, openIndex, type PageData, search } from '../src/search/search.js';

/** The data of these guides, by their address, as a page of the site gets it. */
const data = (guides: Record<string, string>, language = 'en'): PageData[] =>
  makeIndex(
    Object.entries(guides).map(([path, text]) => ({ path, language, title: path, ...withTitle(text) })),
    language,
    '/',
  );
const withTitle = (text: string) => {
  const { title, sections } = read(text);
  return { ...(title && { title }), sections };
};
const open = (guides: Record<string, string>, language?: string) => openIndex(data(guides, language));
/** Where the results lead, the best one first. */
const find = (guides: Record<string, string>, words: string, language = 'en') =>
  search(open(guides, language), words, language).results.map(({ href }) => href);
/** The short text of the first result, with its marks as `[…]`. */
const text = (guide: string, words: string, language = 'en') =>
  search(open({ '/a/': guide }, language), words, language)
    .results[0]?.text.map(([part, marked]) => (marked ? `[${part}]` : part))
    .join('');

describe('the data', () => {
  it('has the sections of each guide in one language, with their address', () => {
    const { sections } = read('# Tea\n\nHot.\n\n## Green & *white*\n\nTwo\nminutes.\n\n#### Deep\n');
    const pages = [
      { path: '/tea/', language: 'en', title: 'Tea', sections },
      { path: '/bn/', language: 'bn', title: 'চা', sections: [] },
    ];
    expect(makeIndex(pages, 'en', '/x/')).toEqual([
      [
        'Tea',
        '/x/tea/',
        [
          ['', '', 'Hot.', ''],
          ['green--white', 'Green & white', 'Two minutes.', ''],
          ['deep', 'Deep', '', ''],
        ],
      ],
    ]);
  });

  it('has a second heading of the first level as a section', () => {
    const { sections } = read('# One\n\na\n\n# Two\n\nb');
    expect(sections.map(({ id, heading, text }) => [id, heading, text])).toEqual([
      ['', 'One', 'a'],
      ['two', 'Two', 'b'],
    ]);
  });

  it('keeps names with a : as one, but not the parts of an object', () => {
    const names = (code: string) => read(`\`\`\`\n${code}\n\`\`\``).sections[0]!.names;
    expect(names('hover:underline on:click node:fs')).toBe('hover:underline on:click node:fs');
    expect(names('{a:1} {size: 2} https://x.dev/y Std::vec 10:30 ok?yes :no')).toBe(
      'size https x.dev/y Std vec 10 30 ok yes no',
    );
  });

  it('keeps a first heading that is not the title', () => {
    const { sections } = read('---\ntitle: Tea\n---\n\n# All about tea\n\nHot.');
    const [page] = makeIndex([{ path: '/', language: 'en', title: 'Tea', sections }], 'en', '/');
    expect(page![2]).toEqual([['', 'All about tea', 'Hot.', '']]);
  });

  it('has the text of lists, tables, notes and footnotes, and no pictures or comments', () => {
    const { sections } = read(
      '## A\n\n- one\n- [x] two\n\n| a | b |\n| - | - |\n| c | `d` |\n\n> [!NOTE]\n> n <!-- no -->\n\n![no](x.png) x[^1]\n\n[^1]: Below',
    );
    expect(sections.map(({ id, text }) => [id, text])).toEqual([
      ['', ''],
      ['a', 'one two a b c d n x'],
      ['fn:1', 'Below'],
    ]);
  });

  it('has each name in code once, and not those of the text', () => {
    const { sections } = read(
      '`water` boils.\n\n```tsx\nimport { water } from \'@tea/pot-lid\';\nwater.boil(100); // দুধ\n<Tea.Cup aria-label="x" water />\n```\n\n    old code',
    );
    expect(sections[0]!.names).toBe('import from @tea/pot-lid water.boil 100 দুধ Tea.Cup aria-label old code');
  });
});

describe('a search', () => {
  it('needs all the words, in any order, and in any part', () => {
    const guides = { '/a/': '# Tea\n\n## Hot water\n\nWait.', '/b/': '# Water\n\nCold.' };
    expect(find(guides, 'wait water tea')).toEqual(['/a/#hot-water']);
    expect(search(open(guides), 'wait water tea', 'en')).toMatchObject({ total: 1, some: false });
  });

  it('gives what has at least half of the words when nothing has all of them, and says so', () => {
    const guides = {
      '/a/': '# Button\n\nPress it. The colour is black.',
      '/b/': '# Dialog\n\nA button opens it.\n\n## Close\n\nWith a key.',
      '/c/': '# Table\n\nHow it is, and to do.',
    };
    const all = (words: string) => {
      const { results, total, some } = search(open(guides), words, 'en');
      expect(total).toBe(results.length);
      return [some, ...results.map(({ href }) => href)];
    };
    expect(all('how do I change the colour of a button')).toEqual([true, '/a/']);
    expect(all('button dialgo')).toEqual([true, '/a/', '/b/']);
    // Small words say nothing, so they do not count.
    expect(all('is it to do dialgo')).toEqual([false]);
    expect(all('the button of xy')).toEqual([true, '/a/', '/b/']);
    expect(all('dialgo tabel close')).toEqual([false]);
    // But they do when there are no others.
    expect(all('not key')).toEqual([true, '/b/#close']);
    // Those of a question never do.
    expect(all('how key')).toEqual([false, '/b/#close']);
    expect(all('dialgo')).toEqual([false]);
    expect(all('colour button')).toEqual([false, '/a/']);
  });

  it('looks for what a question is about, not for the words around it', () => {
    const guides = {
      '/dialog/': '# Dialog\n\nA window over the page.',
      '/search/': '# Search\n\nHow do I make it? Some make a dialog.',
      '/form/': '# Form\n\nHow you make one, and send it to us.',
    };
    expect(find(guides, 'how do I make a dialog')).toEqual(['/dialog/', '/search/']);
    expect(search(open(guides), 'how do I make a dialog', 'en').some).toBe(false);
    // Only what it is about is marked.
    expect(text('Do make a dialog here.', 'make a dialog')).toBe('Do [make a dialog] here.');
    expect(text('Do make a big dialog.', 'make a dialog')).toBe('Do make a big [dialog].');
    // With no others, they are looked for.
    expect(find(guides, 'how you')).toEqual(['/form/']);
  });

  it('marks the words that are there when others are not', () => {
    expect(text('The kettle is hot.', 'kettle of dialgo')).toBe('The [kettle] is hot.');
    const [result] = search(open({ '/a/': 'Hot water.\n\n```ts\npour(tea);\n```' }), 'water dialgo', 'en').results;
    expect(result).toMatchObject({ code: false });
    const [code] = search(open({ '/a/': 'Hot tea.\n\n```ts\npour(tea);\n```' }), 'pour dialgo', 'en').results;
    expect(code).toMatchObject({ code: true });
  });

  it('puts titles before headings, and headings before text', () => {
    const guides = {
      '/a/': '# One\n\nA cup.',
      '/b/': '# Two\n\n## Cup\n\nx',
      '/c/': '# Cup\n\nx',
    };
    expect(find(guides, 'cup')).toEqual(['/c/', '/b/#cup', '/a/']);
  });

  it('puts whole words before starts, and starts before the inside of words', () => {
    const guides = { '/a/': 'The framework.', '/b/': 'We are working.', '/c/': 'Do the work.' };
    expect(find(guides, 'work')).toEqual(['/c/', '/b/', '/a/']);
  });

  it('puts words that stand together first', () => {
    const guides = { '/a/': 'A corner that is pointed.', '/b/': 'It has a pointed corner.' };
    expect(find(guides, 'pointed corner')).toEqual(['/b/', '/a/']);
  });

  it('puts a title and a heading with these words together first', () => {
    expect(find({ '/a/': '# Corner, pointed', '/b/': '# Pointed corner' }, 'pointed corner')).toEqual(['/b/', '/a/']);
    const guides = { '/a/': 'x\n\n## Corner, pointed', '/b/': 'x\n\n## Pointed corner' };
    expect(find(guides, 'pointed corner')).toEqual(['/b/#pointed-corner', '/a/#corner-pointed']);
  });

  it('puts a title that writes the words as one before longer ones', () => {
    const guides = { '/a/': '# DateRangePicker', '/b/': '# DatePicker' };
    expect(find(guides, 'date picker')).toEqual(['/b/', '/a/']);
    const inputs = { '/a/': '# Input\n\nAn input for a pin.', '/b/': '# PinInput\n\nx' };
    expect(find(inputs, 'pin input')).toEqual(['/b/', '/a/']);
  });

  it('counts the title for the other sections too', () => {
    const guides = { '/a/': '# Cups\n\n## Small\n\nkettle', '/b/': '# Kettle\n\n## Small\n\nx' };
    expect(find(guides, 'small kettle')).toEqual(['/b/#small', '/a/#small']);
  });

  it('counts small words in a title little, beside longer ones', () => {
    const guides = {
      '/a/': '# Toolbar\n\nMove left or right with the arrows to choose.',
      '/b/': '# Languages\n\nPages that run right to left are turned round.',
      '/c/': '# На столе\n\nЧашка стоит на полке.',
      '/d/': '# Кухня\n\nЧай стоит на полке.',
    };
    expect(find(guides, 'right to left')).toEqual(['/b/', '/a/']);
    expect(find(guides, 'чай на полке')).toEqual(['/d/']);
    expect(find(guides, 'стоит на полке')[0]).toBe('/c/');
  });

  it('counts short words fully when they are all there is', () => {
    const guides = { '/a/': 'Tab, tab key.', '/b/': '# Tab\n\nx key' };
    expect(find(guides, 'tab')).toEqual(['/b/', '/a/']);
    expect(find(guides, 'tab key')).toEqual(['/b/', '/a/']);
  });

  it('counts short words fully in scripts where they say as much as long ones', () => {
    const bangla = { '/a/': 'থিম বদলানো যায়', '/b/': '# থিম\n\nরং বদলানো যায়' };
    expect(find(bangla, 'থিম বদলানো', 'bn')).toEqual(['/b/', '/a/']);
    const japanese = { '/a/': 'お茶とコーヒー', '/b/': '# お茶\n\nコーヒー' };
    expect(find(japanese, 'お茶コーヒー', 'ja')).toEqual(['/b/', '/a/']);
  });

  it('does not give every section of a guide for its title', () => {
    const guide = '# Date picker\n\n## Keys\n\nArrows.\n\n## Look\n\nThe picker is round.';
    expect(find({ '/a/': guide }, 'date picker')).toEqual(['/a/', '/a/#look']);
    expect(find({ '/a/': guide }, 'date picker keys')).toEqual(['/a/#keys']);
  });

  it('finds names in code, after those in a text', () => {
    const guides = {
      '/a/': '```ts\nconst router = createRouter({ routes });\n```',
      '/b/': 'Call `createRouter()` once.',
    };
    expect(find(guides, 'createRouter')).toEqual(['/b/', '/a/']);
    expect(find(guides, 'createrouter(')).toEqual(['/b/', '/a/']);
    const short = {
      '/a/':
        '```html\n<a class="hover:underline sm:grid-cols-2" on:click={go}>\n```\n\n```ts\nimport fs from "node:fs";\n```',
    };
    for (const words of ['hover:underline', 'on:click', 'node:fs', 'sm:grid-cols', 'underline', 'click', 'fs'])
      expect(find(short, words), words).toEqual(['/a/']);
    const [, inCode] = search(open(guides), 'createRouter', 'en').results;
    expect(inCode).toMatchObject({
      code: true,
      text: [
        ['const router ', false],
        ['createRouter', true],
        [' routes', false],
      ],
    });
  });

  it('takes capitals, accents and the two ways to write a letter as the same', () => {
    for (const [there, typed] of [
      ['Caf\u00e9', 'cafe'],
      ['Cafe\u0301', 'CAF\u00c9'],
      ['ΟΔΟΣ', 'οδος'],
      ['İstanbul', 'istanbul'],
      ['don’t', "don't"],
      ['ＡＢＣ', 'abc'],
      ['soft\u00adware', 'software'],
      ['Işık', 'IŞIK'],
      ['Işık', 'isik'],
      ['Straße', 'STRASSE'],
      ['non\u2011breaking', 'non-breaking'],
      ['Đà Nẵng', 'da nang'],
      ['ज़रूर', 'जरूर'],
      ['على', 'علي'],
      ['مكتبة', 'مكتبه'],
      ['کیف', 'كيف'],
      ['שָׁלוֹם', 'שלום'],
    ] as const) {
      expect(find({ '/a/': there }, typed), there).toEqual(['/a/']);
      expect(find({ '/a/': typed }, there), typed).toEqual(['/a/']);
    }
  });

  it('leaves out the signs around a word, but finds signs alone', () => {
    expect(find({ '/a/': 'Set --color-primary.' }, '"--color-primary",')).toEqual(['/a/']);
    expect(find({ '/a/': 'Use a => b.', '/b/': 'b' }, '=>')).toEqual(['/a/']);
    expect(find({ '/a/': 'x' }, '(.*)+$ [ \\')).toEqual([]);
  });

  it('keeps the signs of a name that is one letter', () => {
    const guides = { '/a/': 'Written in C++, with (c) signs.', '/b/': 'Written in C#.', '/c/': 'A cup.' };
    expect(find(guides, 'C++')).toEqual(['/a/']);
    expect(find(guides, '(c++),')).toEqual(['/a/']);
    expect(find(guides, 'c#')).toEqual(['/b/']);
    expect(find(guides, 'c,').sort()).toEqual(['/a/', '/b/', '/c/']);
    expect(find(guides, 'cup+')).toEqual(['/c/']);
  });

  it('reads only the start of a very long line', () => {
    expect(find({ '/a/': 'tea' }, `tea${' '.repeat(200)}milk`)).toEqual(['/a/']);
  });

  it('gives nothing for nothing', () => {
    for (const words of ['', '  \n', '\u200d']) expect(search(open({ '/a/': 'x' }), words, 'en').total).toBe(0);
  });

  it('shows the best 20, and tells how many there are', () => {
    const guides = Object.fromEntries(Array.from({ length: 30 }, (_, at) => [`/${at}/`, 'tea']));
    const { results, total } = search(open(guides), 'tea', 'en');
    expect([results.length, total]).toEqual([20, 30]);
  });

  it('writes the address of a section in any letters', () => {
    expect(find({ '/a/': '## গরম পানি' }, 'পানি', 'bn')).toEqual([`/a/#${encodeURIComponent('গরম-পানি')}`]);
  });
});

describe('Bangla', () => {
  const guides = {
    '/book/': '# বই\n\nবইয়ের তালিকা পড়ুন',
    '/house/': '# বাড়ি\n\nবাড়ির ঠিকানা লিখুন',
    '/theme/': '# থিম\n\nরঙের দুটি মান থাকে',
    '/river/': '# আষাঢ়\n\nআষাঢ়ের বৃষ্টি',
    '/work/': '# কাজ\n\nকার্যক্রম শুরু করুন, র‍্যাব',
    '/form/': '# ফর্ম\n\nক্ষমতা ও জ্ঞান, ২০২৬ সালে',
  };
  const searches = [
    ['বা\u09dcি', '/house/'],
    ['বা\u09a1\u09bcি', '/house/'],
    ['বই', '/book/'],
    ['বই\u09dfের', '/book/'],
    ['বই\u09af\u09bcের', '/book/'],
    ['আষা\u09dd', '/river/'],
    ['আষা\u09a2\u09bc', '/river/'],
    ['র\u09cd\u09afাব', '/work/'],
    ['র\u200d\u09cd\u09afাব', '/work/'],
    ['ক্\u200cষমতা', '/form/'],
    ['ক্ষম', '/form/'],
    ['রঙের মান', '/theme/'],
    ['পড়ুন', '/book/'],
    ['2026', '/form/'],
    ['২০২৬', '/form/'],
  ] as const;

  it.each(searches)('finds %s', (words, page) => {
    expect(find(guides, words, 'bn')[0]).toBe(page);
    // As a guide may be saved in either form.
    for (const form of ['NFC', 'NFD'] as const) {
      const other = Object.fromEntries(Object.entries(guides).map(([path, guide]) => [path, guide.normalize(form)]));
      expect(find(other, words, 'bn')[0], form).toBe(page);
    }
  });

  it('gives what has some of the words of a question', () => {
    const { results, some } = search(open(guides, 'bn'), 'বাড়ির ঠিকানা কোথায় লিখব', 'bn');
    expect([some, results.map(({ href }) => href)]).toEqual([true, ['/house/']]);
  });

  it('is marked on whole letters', () => {
    expect(text('ক্ষমতা ও জ্ঞান', 'ক', 'bn')).toBe('[ক্ষ]মতা ও জ্ঞান');
    expect(text('ক্ষমতা ও জ্ঞান', 'জ', 'bn')).toBe('ক্ষমতা ও [জ্ঞা]ন');
    expect(text('একটি র‍্যাব দল', 'র', 'bn')).toBe('একটি [র‍্যা]ব দল');
    expect(text('বাড়ির পাশে', 'বাড\u09bc', 'bn')).toBe('[বাড়ি]র পাশে');
  });
});

describe('other scripts', () => {
  it('finds Arabic without its vowel marks', () => {
    const guides = { '/a/': 'الشَّايُ الأخضر', '/b/': 'قهوة ٢٠' };
    expect(find(guides, 'الشاي', 'ar')).toEqual(['/a/']);
    expect(find(guides, 'الاخضر', 'ar')).toEqual(['/a/']);
    expect(find(guides, 'قـهـوة 20', 'ar')).toEqual(['/b/']);
    expect(text('الشَّايُ الأخضر', 'الشاي', 'ar')).toBe('[الشَّايُ] الأخضر');
  });

  it('marks joined letters as one, also where Intl.Segmenter does not', () => {
    expect(text('ಕ್ಷಮೆ', 'ಕ', 'kn')).toBe('[ಕ್ಷ]ಮೆ');
  });

  it('finds words of languages that have no spaces between them', () => {
    const guides = { '/a/': 'お茶の適切な温度は八十度です。', '/b/': 'お茶を飲む。' };
    expect(find(guides, 'お茶温度', 'ja')).toEqual(['/a/']);
    expect(find({ '/a/': 'อุณหภูมิของน้ำ' }, 'น้ำอุณหภูมิ', 'th')).toEqual(['/a/']);
  });
});

describe('the short text', () => {
  const long = `${'Before it. '.repeat(30)}The pointed corner is here. ${'After it. '.repeat(30)}`;

  it('stands around the words, and is cut between words', () => {
    const shown = text(long, 'pointed corner')!;
    expect(shown).toContain('The [pointed corner] is here.');
    expect(shown).toMatch(/^…(Before|it\.) .* (After|it\.)…$/);
    expect(shown.length).toBeLessThan(220);
  });

  it('stands around the best place, not the first', () => {
    expect(text(`A framework. ${'Before it. '.repeat(30)}Do the work here.`, 'work')).toContain('Do the [work] here.');
  });

  it('marks letters that are two when they are folded', () => {
    expect(text('Große Straße hier', 'STRASSE', 'de')).toBe('Große [Straße] hier');
    expect(text('Die Straße', 'stras', 'de')).toBe('Die [Straß]e');
    expect(text('ज़रूर यह', 'जरूर', 'hi')).toBe('[ज़रूर] यह');
    expect(text('Đà Nẵng', 'nang', 'vi')).toBe('Đà [Nẵng]');
  });

  it('is the start when the words are only in the title', () => {
    expect(text(`# Tea\n\n${long}`, 'tea')).toMatch(/^Before it\./);
    expect(search(open({ '/a/': '# Tea' }), 'tea', 'en').results[0]!.text).toEqual([]);
  });

  it('marks where words start, and their inside only when there is no start', () => {
    expect(text('A cat has a tail.', 'a')).toBe('[A] cat has [a] tail.');
    expect(text('The framework.', 'work')).toBe('The frame[work].');
  });

  it('never cuts what is one sign', () => {
    const family = '👨‍👩‍👧';
    expect(text(`x ${family} y`, '👨')).toBe(`x [${family}] y`);
    expect(text(`${family.repeat(60)}tea${family.repeat(60)}`, 'tea')).toMatch(
      new RegExp(`^…(${family})+\\[tea\\](${family})+…$`),
    );
    expect(text('ﬁne', 'f')).toBe('[ﬁ]ne');
  });
});

describe('odd words', () => {
  const guides = Object.fromEntries(
    Array.from({ length: 300 }, (_, at) => [`/${at}/`, `# Page ${at}\n\n${'a b (c) aaa ab '.repeat(300)}`]),
  );
  const index = open(guides);

  it.each([
    ['letters', 'a'.repeat(100_000)],
    ['words', 'a b c d e f g '.repeat(8_000)],
    ['different words', Array.from({ length: 20_000 }, (_, at) => at.toString(36)).join(' ')],
    ['signs', '(.*+?^$|[]{}\\)'.repeat(8_000)],
    ['spaces', ' '.repeat(100_000)],
    ['marks', `a${'\u0301'.repeat(100_000)}`],
    ['half a sign', '\ud83d'],
    ['two halves', '\ude00\ud83d a'],
    ['right to left', '\u202eشاي\u202c a'],
    ['nothing at all', '\0'],
  ])('of %s are no problem', (_, words) => {
    const start = performance.now();
    expect(() => search(index, words, 'en')).not.toThrow();
    // Far more than it takes, for a busy computer.
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('in a guide are no problem', () => {
    const start = performance.now();
    for (const odd of ['@', '-', 'a-', 'a', '\u0301', '\ud83d', '.', 'ক্'])
      for (const code of ['', '```\n']) find({ '/a/': `${code}x ${odd.repeat(100_000)}` }, 'x');
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it('keep their HTML as text', () => {
    expect(text('`<img src=x onerror=alert(1)>`', 'img')).toBe('<[img] src=x onerror=alert(1)>');
  });

  it('are the same when folded twice', () => {
    for (const odd of ['İ', 'ẞ', 'ı', 'Đ', '\u2011', 'ى', 'क़', 'ß', 'ﬁ', 'ড়', 'ΣΑΣ', '①', '٣', '한국어', 'が'])
      expect(fold(fold(odd)), odd).toBe(fold(odd));
    expect(fold('が')).not.toBe(fold('か'));
  });
});
