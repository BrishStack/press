import type { MarkdownIt, StateBlock, StateInline, Token } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import { html } from './html.js';

const REFERENCE = /\[\^([^\]\s]{1,200})\]/y;
/** The names of the footnotes that a guide explains. Capitals make no difference. */
const known = (env: Record<string | symbol, unknown>) => (env.footnotes ??= new Set()) as Set<string>;

/** `[^1]: text`, and what is written further in below it. */
function explanation(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const first = state.bMarks[startLine]! + state.tShift[startLine]!;
  const end = state.eMarks[startLine]!;
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  REFERENCE.lastIndex = first;
  const label = REFERENCE.exec(state.src)?.[1]?.toLowerCase();
  if (label === undefined || REFERENCE.lastIndex >= end || state.src[REFERENCE.lastIndex] !== ':') return false;
  if (silent) return true;
  known(state.env).add(label);

  const { parentType } = state;
  const { bMarks, tShift, sCount } = state;
  const old = [bMarks[startLine]!, tShift[startLine]!, sCount[startLine]!] as const;
  // The rest of this line is read as if it stood four further in, as the lines below it do.
  const after = REFERENCE.lastIndex + 1;
  const text = Math.min(state.skipSpaces(after), end);
  bMarks[startLine] = after;
  tShift[startLine] = text - after;
  state.blkIndent += 4;
  sCount[startLine] = state.blkIndent;
  state.parentType = 'footnote';

  const open = state.push('footnote_open', '', 1);
  open.meta = { label };
  open.map = [startLine, startLine + 1];
  state.md.block.tokenize(state, startLine, endLine);
  state.push('footnote_close', '', -1);

  state.parentType = parentType;
  state.blkIndent -= 4;
  [bMarks[startLine], tShift[startLine], sCount[startLine]] = old;
  return true;
}

/** `[^1]` in a text, when it is explained somewhere. */
function reference(state: StateInline, silent: boolean): boolean {
  REFERENCE.lastIndex = state.pos;
  const label = REFERENCE.exec(state.src)?.[1]?.toLowerCase();
  if (label === undefined || REFERENCE.lastIndex > state.posMax || !known(state.env).has(label)) return false;
  const end = REFERENCE.lastIndex;
  if (!silent) state.push('footnote_ref', '', 0).meta = { label };
  state.pos = end;
  return true;
}

/** Moves the footnotes to the end, in the order of their use. Those nothing names are left out. */
export function placeFootnotes(tokens: Token[]): Token[] {
  const texts = new Map<string, Token[]>();
  const main: Token[] = [];
  const open = [main];
  for (const token of tokens) {
    if (token.type === 'footnote_open') {
      const text: Token[] = [];
      const label = token.meta!.label as string;
      if (!texts.has(label)) texts.set(label, text);
      open.push(text);
    } else if (token.type === 'footnote_close') open.pop();
    else open.at(-1)!.push(token);
  }

  const order: string[] = [];
  const uses = new Map<string, string[]>();
  const count = (list: Token[]) => {
    for (const token of list)
      for (const child of token.children ?? []) {
        if (child.type !== 'footnote_ref') continue;
        const label = child.meta!.label as string;
        if (!uses.has(label)) uses.set(label, []);
        const ids = uses.get(label)!;
        const number = ids.length ? order.indexOf(label) + 1 : order.push(label);
        // No heading can have an id with a `:`.
        const id = `fnref:${number}${ids.length ? `:${ids.length + 1}` : ''}`;
        ids.push(id);
        child.meta = { number, id };
      }
  };
  count(main);
  // It grows while it is read: a footnote may name others.
  for (const label of order) count(texts.get(label)!);
  if (!order.length) return main;

  main.push(Object.assign(html('html_block', ''), { type: 'footnotes_open' }));
  for (const [at, label] of order.entries()) {
    const text = texts.get(label)!;
    const back = Object.assign(html('html_inline', ''), { type: 'footnote_back', meta: { ids: uses.get(label)! } });
    const last = text.at(-1)?.type === 'paragraph_close' ? text.at(-2)?.children : undefined;
    last?.push(html('html_inline', ' '), back);
    // One by one: a very long footnote has more parts than a call can take.
    main.push(Object.assign(html('html_block', `<li id="fn:${at + 1}">\n`), { meta: { footnote: at + 1 } }));
    for (const token of text) main.push(token);
    if (!last) main.push(back, html('html_block', '\n'));
    main.push(Object.assign(html('html_block', '</li>\n'), { meta: { footnote: 0 } }));
  }
  main.push(html('html_block', '</ol>\n</section>\n'));
  return main;
}

export function footnotes(md: MarkdownIt): void {
  md.block.ruler.before('reference', 'footnote', explanation, { alt: ['paragraph', 'reference'] });
  md.inline.ruler.after('image', 'footnote_ref', reference);
  const { escapeHtml } = md.utils;
  md.renderer.rules.footnotes_open = (_tokens, _at, _options, env) =>
    `<section class="footnotes" role="doc-endnotes" aria-label="${escapeHtml((env!.texts as Texts).footnotes)}">\n<ol>\n`;
  md.renderer.rules.footnote_back = (tokens, at, _options, env) => {
    const ids = tokens[at]!.meta!.ids as string[];
    const name = escapeHtml((env!.texts as Texts).back);
    // The sign after the arrow keeps it a letter, not a picture.
    return ids
      .map((id, use) => {
        const label = ids.length > 1 ? `${name} (${use + 1})` : name;
        return `<a href="#${id}" role="doc-backlink" aria-label="${label}">↩\uFE0E</a>`;
      })
      .join(' ');
  };
  md.renderer.rules.footnote_ref = (tokens, at) => {
    const { number, id } = tokens[at]!.meta as { number: number; id: string };
    return `<sup><a href="#fn:${number}" id="${id}" role="doc-noteref">${number}</a></sup>`;
  };
}
