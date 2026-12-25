import markdownIt, { type Token } from 'markdown-it';
import { type CodeInfo, drawCode, type Live, readInfo } from './code.js';
import type { Texts } from '../theme/texts.js';
import type { Colours } from './colours.js';
import { comments } from './comments.js';
import { footnotes, placeFootnotes } from './footnotes.js';
import { readFront } from './front.js';
import { github } from './github.js';
import type { Heading } from './heading.js';
import { html } from './html.js';
import { lines } from './lines.js';
import { createSlugger } from './slug.js';
import { tables } from './tables.js';

export type { Live } from './code.js';
export type { Heading } from './heading.js';

/** Where a link or a picture leads. Without an address it is left out of the page. */
export interface Target {
  href?: string;
  width?: number;
  height?: number;
}
export interface RenderOptions {
  colours: Colours;
  /** In the language of the guide. */
  texts: Texts;
  link: (href: string, line: number) => Target;
  picture: (href: string, line: number) => Target;
  problem: (line: number, message: string) => void;
}

const md = markdownIt({ html: false, linkify: true }).use(footnotes).use(github).use(comments).use(tables).use(lines);
// Only whole addresses in a text become links. `x.com` stays a text.
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });
for (const other of ['ftp:', '//', 'mailto:']) md.linkify.add(other, null);
// Every link becomes a token, and `render` asks for the address of each. So a refused one can be told with its line.
md.validateLink = () => true;

/** Text for people: without signs, pictures and footnotes. */
const plain = (tokens: Token[]) =>
  tokens
    .map(({ type, content }) => (type === 'text' || type === 'code_inline' ? content : /break$/.test(type) ? ' ' : ''))
    .join('')
    .trim();

function parse(source: string) {
  const front = readFront(source);
  const tokens = placeFootnotes(md.parse(front.body, {}));
  const slug = createSlugger();
  const headings: Heading[] = [];
  for (const [at, token] of tokens.entries()) {
    if (token.type !== 'heading_open') continue;
    const text = plain(tokens[at + 1]!.children!);
    if (!text) continue;
    const id = slug(text);
    token.attrSet('id', id);
    headings.push({ level: Number(token.tag.slice(1)), text, id });
  }
  return { front, tokens, headings };
}

/** What a guide says about itself. */
export function read(source: string): {
  title: string | undefined;
  description: string;
  headings: Heading[];
  home: boolean;
} {
  const { front, tokens, headings } = parse(source);
  const title = front.title ?? headings.find(({ level }) => level === 1)?.text;
  let { description = '' } = front;
  for (let at = 0; !description && at < tokens.length; at++)
    if (tokens[at]!.type === 'paragraph_open' && tokens[at]!.level === 0)
      description = plain(tokens[at + 1]!.children!);
  return { title, description, headings, home: front.home };
}

/** Gives every link and picture its address. */
function resolve(tokens: Token[], { link, picture }: RenderOptions): void {
  let line = 0;
  for (const token of tokens) {
    // The text of a table cell does not know its line, but its row does.
    if (token.map) line = token.map[0] + 1;
    for (const child of token.children ?? []) {
      const at = line + (child.map?.[0] ?? 0);
      if (child.type === 'link_open') {
        const { href } = link(String(child.attrGet('href') ?? ''), at);
        child.attrs = href === undefined ? null : child.attrs;
        if (href !== undefined) child.attrSet('href', href);
      } else if (child.type === 'image') {
        const { href, width, height } = picture(String(child.attrGet('src') ?? ''), at);
        child.attrSet('src', href ?? '');
        if (width !== undefined) child.attrSet('width', width);
        if (height !== undefined) child.attrSet('height', height);
      }
    }
  }
}

/**
 * Puts code blocks with a `tab` that stand one after another in one box, under a row of tabs. The row shows only where
 * a script can use it: without one, all blocks stand below each other with their names.
 */
function groupTabs(tokens: Token[], texts: Texts): Token[] {
  const tabOf = (token: Token | undefined) => (token?.meta?.code as CodeInfo | undefined)?.tab;
  const { escapeHtml } = md.utils;
  const result: Token[] = [];
  let group = 0;
  for (let at = 0; at < tokens.length; at++) {
    if (tabOf(tokens[at]) === undefined) {
      result.push(tokens[at]!);
      continue;
    }
    const start = at;
    while (tabOf(tokens[at + 1]) !== undefined) at++;
    const blocks = tokens.slice(start, at + 1);
    group++;
    const row = blocks.map((block, index) => {
      // No heading can have an id with a `:`.
      const id = `tab:${group}:${index + 1}`;
      Object.assign(block.meta!.code as CodeInfo, { id, first: index === 0 });
      const state = `aria-controls="${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}"`;
      return `<button type="button" role="tab" id="${id}:name" ${state}>${escapeHtml(tabOf(block)!)}</button>`;
    });
    const list = `<div role="tablist" aria-label="${escapeHtml(texts.tabs)}">${row.join('')}</div>`;
    result.push(html('html_block', `<div class="tabs">\n${list}\n`), ...blocks, html('html_block', '</div>\n'));
  }
  return result;
}

/** Whether a text is one link and nothing else. */
const isLink = ({ children }: Token) =>
  children?.[0]?.type === 'link_open' &&
  children.findIndex(({ type }) => type === 'link_close') === children.length - 1;

/** A guide as HTML, with its live examples. */
export async function render(source: string, options: RenderOptions): Promise<{ html: string; live: Live[] }> {
  const { front, tokens } = parse(source);
  const { colours, texts, problem } = options;
  const live: Live[] = [];
  for (const [line, message] of front.wrong) problem(line, message);
  resolve(tokens, options);

  for (const [at, token] of tokens.entries()) {
    if (front.home && token.type === 'paragraph_open' && token.level === 0 && isLink(tokens[at + 1]!))
      token.attrSet('class', 'action');
    if (token.type === 'fence') {
      const line = token.map![0] + 1;
      const info = readInfo(md.utils.unescapeAll(token.info), token.content, (message) => problem(line, message));
      token.meta = { code: info };
      if (info.live) live.push({ line, language: info.language, code: token.content, ...info.live });
      await colours.load(info.language);
    } else if (token.type === 'code_block') token.meta = { code: { language: '', marks: new Map() } };
    else if (/^t[hd]_open$/.test(token.type) && token.attrs)
      token.attrs = [['class', `align-${String(token.attrGet('style')).replace('text-align:', '')}`]];
  }

  const draw = (list: Token[], at: number) =>
    drawCode(md, list[at]!.content, list[at]!.meta!.code as CodeInfo, colours, texts);
  const renderer = Object.assign(Object.create(md.renderer) as typeof md.renderer, {
    rules: { ...md.renderer.rules, fence: draw, code_block: draw },
  });
  return { html: renderer.render(groupTabs(tokens, texts), md.options, { texts }), live };
}
