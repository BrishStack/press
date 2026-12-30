// The search itself. It runs in the browser, and needs no page. All that goes in and comes out is text, never HTML.

type SectionData = [id: string, heading: string, text: string, names: string];
/** A page as it is sent to the browser. */
export type PageData = [title: string, href: string, sections: SectionData[], language?: string];

/** A section, ready to be searched. */
interface Entry {
  title: string;
  href: string;
  heading: string;
  text: string;
  names: string;
  /** When it is not the one of the search. */
  language: string | undefined;
  isStart: boolean;
  /** The same four, folded. */
  folded: { title: string; heading: string; text: string; names: string };
}

export interface Result {
  title: string;
  /** Empty for the start of a page. */
  heading: string;
  href: string;
  /** A short text around the words that were found, in parts: those with `true` are the words. */
  text: [part: string, marked: boolean][];
  /** Whether that text is a list of names in code. */
  code: boolean;
  /** The language of the page, when it is not the one of the search. */
  language: string | undefined;
}

/** How many are shown. */
const MOST = 20;
/** How much is read of what was typed: a line that long finds nothing more. */
const LONGEST = 200;

// Accents, the vowel marks of Hebrew and Arabic, the dot below ज़, and signs that only say how letters join. The dot
// below ড় stays: without it, it is another letter.
const SILENT =
  /[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed\u093c\u00ad\u200b-\u200f\u2060\ufeff]/g;

/** Letters and signs that are typed as others. */
const SAME: Record<string, string> = {
  ...{ ς: 'σ', '’': "'", '\u2010': '-', ı: 'i', ß: 'ss', đ: 'd' },
  ...{ ى: 'ي', ی: 'ي', ة: 'ه', ک: 'ك' },
};

/**
 * Makes texts equal that readers take for the same: capitals, accents, the two ways to type a letter such as ড়, with or
 * without joiners, and the digits of other scripts.
 */
export function fold(text: string): string {
  // Most texts, much faster.
  if (!/[^\s!-~]/.test(text)) return text.toLowerCase();
  return (
    text
      .normalize('NFKD')
      .toLowerCase()
      .replace(SILENT, '')
      .replace(/[ς’\u2010ıßđىیةک]/g, (sign) => SAME[sign]!)
      // Arabic and Persian digits, then those of Hindi and Bangla.
      .replace(/[٠-٩۰-۹०-९০-৯]/g, (digit) => {
        const code = digit.charCodeAt(0);
        return String((code - (code < 0x900 ? 0x660 : 0x966)) & 15);
      })
  );
}

/** Gets the data ready, once. */
export const openIndex = (pages: PageData[]): Entry[] =>
  pages.flatMap(([title, href, sections, language]) => {
    const foldedTitle = fold(title);
    return sections.map(([id, heading, text, names]) => ({
      ...{ title, heading, text, names, language, isStart: !id },
      href: id ? `${href}#${encodeURIComponent(id)}` : href,
      folded: { title: foldedTitle, heading: fold(heading), text: fold(text), names: fold(names) },
    }));
  });

const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** The words of what was typed, folded, without the signs around them. */
function wordsOf(typed: string, language: string): string[] {
  const words = typed
    .slice(0, LONGEST)
    .split(/\s+/)
    .flatMap((word) =>
      NO_SPACES.test(word)
        ? [...new Intl.Segmenter(language, { granularity: 'word' }).segment(word)].map(({ segment }) => segment)
        : word,
    )
    .map(fold)
    // Signs alone are kept: someone may look for `=>`.
    .map((word) => {
      const start = word.replace(/^[^\p{L}\p{M}\p{N}_$]+/u, '');
      // C++ and C#
      const [name] = /^\p{L}[+#]+(?!.*[\p{L}\p{N}])/u.exec(start) ?? [];
      return name ?? (start.replace(/[^\p{L}\p{M}\p{N}_$]+$/u, '') || word);
    });
  return [...new Set(words.filter(Boolean))];
}

/** Half of a sign that needs two is a part of a word too. */
const LETTER = /[\p{L}\p{M}\p{N}\ud800-\udfff]/u;
const isLetter = (text: string, at: number) => at >= 0 && at < text.length && LETTER.test(text[at]!);

interface Place {
  /** 0 when it is not there, 1 inside a word, 2 at the start of one, 3 as a whole word. */
  rank: 0 | 1 | 2 | 3;
  at: number;
}
/** The best place of a word in a folded text. */
function place(text: string, word: string): Place {
  let best: Place = { rank: 0, at: -1 };
  let at = text.indexOf(word);
  // shortcut: the first 50 places, when a letter is in there thousands of times.
  for (let step = 0; at >= 0 && step < 50; step++, at = text.indexOf(word, at + 1)) {
    const rank = isLetter(text, at - 1) ? 1 : isLetter(text, at + word.length) ? 2 : 3;
    if (rank > best.rank) best = { rank, at };
    if (rank === 3) break;
  }
  return best;
}

/** Such as "to", "is" and "на". In other scripts, three letters may say as much as a long word: থিম. */
const SMALL = /^[a-z\u00e0-\u052f]{1,3}$/;

/** Words of a question that say nothing about what is looked for. They help to order what is found, no more. */
const FILLING = new Set(
  'a an and are be can could do does did for from get have how i in is it make me my of on or our should that the there this to use want we what when where which who why with would you your'.split(
    ' ',
  ),
);

/** How well a section fits, or 0 when it has fewer of the words than are needed. */
function score({ folded, isStart }: Entry, words: string[], real: string[], phrase: string, needed: number): number {
  const { title, heading, text, names } = folded;
  let sum = 0;
  let own = false;
  let has = 0;
  const hasLong = words.some((word) => !SMALL.test(word));
  for (const word of words) {
    const inTitle = place(title, word).rank;
    const inHeading = place(heading, word).rank;
    const inText = place(text, word).rank;
    const inNames = inTitle || inHeading || inText ? 0 : place(names, word).rank;
    if (real.includes(word)) {
      if (inTitle || inHeading || inText || inNames) has++;
      else if (needed === real.length) return 0;
      own ||= isStart || !!(inHeading || inText || inNames);
    }
    // "right to left" is not about the Toolbar.
    const isSmall = (hasLong && SMALL.test(word)) || !real.includes(word);
    // The title is the heading of the start of the page.
    const [titleWeight, headingWeight] = isSmall ? [1, 1] : [isStart ? 7 : 3, 4];
    sum += inTitle * titleWeight + inHeading * headingWeight + inText + inNames / 2;
  }
  // The other sections of a guide do not all come for its title.
  if (!own || has < needed) return 0;
  if (words.length > 1) {
    // Also "date picker" in `DatePicker`.
    if (title.includes(phrase) || title.includes(words.join(''))) sum += isStart ? 21 : 4;
    if (heading.includes(phrase)) sum += 8;
    if (text.includes(phrase)) sum += 4;
  }
  return sum;
}

/** The place in a text that a place in its folded form comes from. */
function origin(text: string, at: number): number {
  let [low, high] = [0, text.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (fold(text.slice(0, middle + 1)).length > at) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Joins the letter before it to the one after it, such as ক্ষ. Browsers keep those together in some scripts only. */
const JOINS = /[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d]\u200d?$/;
function lettersOf(text: string, segmenter: Intl.Segmenter): string[] {
  const letters: string[] = [];
  for (const { segment } of segmenter.segment(text))
    if (JOINS.test(letters.at(-1) ?? '')) letters[letters.length - 1] += segment;
    else letters.push(segment);
  return letters;
}

/** A short text around the first of the best places, with the words marked. */
function shorten(text: string, folded: string, words: string[], language: string): Result['text'] {
  const segmenter = new Intl.Segmenter(language);
  const [best] = words.map((word) => place(folded, word)).sort((a, b) => b.rank - a.rank);
  const at = best!.rank ? origin(text, best!.at) : 0;
  const whole = segmenter.segment(text);
  let [from, to] = [0, text.length];
  if (at > 60) {
    const space = text.indexOf(' ', at - 60);
    from = space >= 0 && space < at ? space + 1 : whole.containing(at - 40)!.index;
  }
  if (from + 180 < to) {
    const space = text.lastIndexOf(' ', from + 180);
    to = space > at ? space : whole.containing(from + 180)!.index;
  }

  const letters = lettersOf(text.slice(from, to), segmenter);
  /** The letter that each part of the folded text comes from. */
  const owners: number[] = [];
  let short = '';
  for (const [index, letter] of letters.entries()) {
    const part = fold(letter);
    short += part;
    for (let each = 0; each < part.length; each++) owners.push(index);
  }
  const marked = new Set<number>();
  for (const word of words) {
    const inside = place(short, word).rank === 1;
    for (let found = short.indexOf(word); found >= 0; found = short.indexOf(word, found + word.length))
      if (inside || !isLetter(short, found - 1))
        for (let each = 0; each < word.length; each++) marked.add(owners[found + each]!);
  }

  const parts: Result['text'] = [];
  const add = (part: string, isMarked: boolean) => {
    const last = parts.at(-1);
    if (last?.[1] === isMarked) last[0] += part;
    else parts.push([part, isMarked]);
  };
  if (from > 0) add('…', false);
  for (const [index, letter] of letters.entries()) add(letter, marked.has(index));
  if (to < text.length) add('…', false);
  return parts;
}

/** The sections that have at least so many of the words that say something, the best first. */
function rank(index: Entry[], words: string[], real: string[], needed: number) {
  const phrase = words.join(' ');
  return index
    .map((entry) => ({ entry, points: score(entry, words, real, phrase, needed) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points);
}

/**
 * Finds the sections that have all of these words, the best first, but for those that only fill a question, such as
 * "how do I". The words may be unfinished. When there is none, it gives those with at least half of the words that say something, and `some` is true. It reads
 * through all the text each time, which is fast enough for a thousand pages.
 */
export function search(
  index: Entry[],
  typed: string,
  language: string,
): { results: Result[]; total: number; some: boolean } {
  const all = wordsOf(typed, language);
  const saying = all.filter((word) => !FILLING.has(word));
  let words = saying.length ? saying : all;
  let found = words.length ? rank(index, all, words, words.length) : [];
  const some = !found.length && words.length > 1;
  if (some) {
    const long = words.filter((word) => !SMALL.test(word));
    if (long.length) words = long;
    found = rank(index, words, words, words.length / 2);
  }
  const results = found.slice(0, MOST).map(({ entry }) => {
    const { title, heading, href, text, names, folded, language: own } = entry;
    const code = words.some(
      (word) =>
        folded.names.includes(word) &&
        ![folded.title, folded.heading, folded.text].some((there) => there.includes(word)),
    );
    const parts = all.length > 1 ? [all.join(' '), ...words] : words;
    return {
      ...{ title, heading, href, code, language: own },
      text: code ? shorten(names, folded.names, parts, language) : shorten(text, folded.text, parts, language),
    };
  });
  return { results, total: found.length, some: some && found.length > 0 };
}
