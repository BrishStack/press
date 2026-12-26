import type { Token } from 'markdown-it';
import type { CodeInfo } from './code.js';

/** The text from one heading to the next, as the search reads it. */
export interface Section {
  /** Empty for the start of the page. */
  id: string;
  heading: string;
  text: string;
  /** The names in its code, which its text does not have. */
  names: string;
}

/** Whether the page shows what this block makes, and not its code. */
export const hidesCode = ({ meta }: Token) => (meta?.code as CodeInfo | undefined)?.live?.only === true;

/** Text for people: without signs, pictures and footnotes. */
export const plain = (tokens: Token[]) =>
  tokens
    .map(({ type, content }) => (type === 'text' || type === 'code_inline' ? content : /break$/.test(type) ? ' ' : ''))
    .join('')
    .trim();

/** `createRouter`, `aria-label`, `Select.Trigger`, `@brishstack/ui/select`, `on:click` */
const NAME =
  /@?[\p{L}\p{N}_$][\p{L}\p{M}\p{N}_$\u200c\u200d]*(?:(?:[-./]+|:(?=\p{L}))[\p{L}\p{N}_$][\p{L}\p{M}\p{N}_$\u200c\u200d]*)*/gu;

/**
 * The sections of a guide. Of its code they have each name once, and not the lines: so `createRouter` is found, and long
 * examples, which say the same words again and again, neither fill the results nor what a reader has to load.
 */
export function sectionsOf(tokens: Token[]): Section[] {
  const start = { id: '', heading: '', text: [] as string[], code: [] as string[] };
  const all = [start];
  let isFirst = true;
  for (const [at, { type, tag, content, children }] of tokens.entries()) {
    const token = tokens[at]!;
    const last = all.at(-1)!;
    if (type === 'heading_open') {
      const id = String(token.attrGet('id') ?? '');
      const heading = plain(tokens[at + 1]!.children!);
      // The title is the start of the page, with what may stand above it.
      if (isFirst && tag === 'h1') start.heading = heading;
      else if (id) all.push({ id, heading, text: [], code: [] });
      isFirst = false;
    } else if (type === 'footnotes_open') all.push({ id: 'fn:1', heading: '', text: [], code: [] });
    // Code that the page does not show is not found either.
    else if ((type === 'fence' && !hidesCode(token)) || type === 'code_block') last.code.push(content);
    else if (type === 'inline' && tokens[at - 1]?.type !== 'heading_open') last.text.push(plain(children!));
  }
  return all.map(({ id, heading, text, code }) => {
    const shown = text.filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const known = new Set(shown.match(NAME));
    const names = [...new Set(code.join('\n').match(NAME))].filter((name) => name.length > 1 && !known.has(name));
    return { id, heading, text: shown, names: names.join(' ') };
  });
}
