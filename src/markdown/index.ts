import markdownIt, { type Token } from 'markdown-it';
import type { MarkdownHook } from '../config/define.js';
import { type Block, type CodeInfo, drawCode, readInfo, type Shown } from './code.js';
import type { Texts } from '../theme/texts.js';
import type { Colours } from './colours.js';
import { comments } from './comments.js';
import { footnotes, placeFootnotes } from './footnotes.js';
import { readFront } from './front.js';
import { github } from './github.js';
import type { Heading } from './heading.js';
import { html } from './html.js';
import { lines } from './lines.js';
import { plain, type Section, sectionsOf } from './sections.js';
import { createSlugger } from './slug.js';
import { tables } from './tables.js';
import { write } from './write.js';

export { type Block, type CodeInfo, isScript, type Shown } from './code.js';
export type { Heading } from './heading.js';
export type { Section } from './sections.js';

/** Where a link or a picture leads. Without an address it is left out of the page. */
export interface Target {
  href?: string;
  /** Where it leads from the text alone, when that is another address. */
  plain?: string | undefined;
  width?: number;
  height?: number;
}
export interface RenderOptions {
  colours: Colours;
  /** In the language of the guide. */
  texts: Texts;
  link: (href: string, line: number) => Target;
  picture: (href: string, line: number) => Target;
  /** What the live example at this line became. */
  example: (line: number) => Shown;
  problem: (line: number, message: string) => void;
  /** Configures the `markdown-it` instance used to render the guide. */
  markdown?: MarkdownHook | undefined;
}

function createMarkdown(setup?: MarkdownHook) {
  const instance = markdownIt({ html: false, linkify: true })
    .use(footnotes)
    .use(github)
    .use(comments)
    .use(tables)
    .use(lines);
  // Only whole addresses in a text become links. `x.com` stays a text.
  instance.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });
  for (const other of ['ftp:', '//', 'mailto:']) instance.linkify.add(other, null);
  // Every link becomes a token, and `render` asks for the address of each. So a refused one can be told with its line.
  instance.validateLink = () => true;
  if (setup) setup(instance);
  return instance;
}

const defaultMd = createMarkdown();
const configured = new WeakMap<MarkdownHook, ReturnType<typeof markdownIt>>();

function getMarkdown(setup?: MarkdownHook) {
  if (!setup) return defaultMd;
  let instance = configured.get(setup);
  if (!instance) {
    instance = createMarkdown(setup);
    configured.set(setup, instance);
  }
  return instance;
}

/** A line of a guide, and what there is to say about it. */
export type Told = [line: number, message: string];

function parse(source: string, md: ReturnType<typeof markdownIt> = defaultMd) {
  const front = readFront(source);
  const tokens = placeFootnotes(md.parse(front.body, {}));
  const slug = createSlugger();
  const headings: Heading[] = [];
  const blocks: Block[] = [];
  const wrong = [...front.wrong];
  const advice: Told[] = [];
  let titles = 0;
  // The page has a title above all else, also when the guide has none.
  let above = 1;
  let line = 0;
  for (const [at, token] of tokens.entries()) {
    if (token.map) line = token.map[0] + 1;
    if (token.type === 'fence') {
      const info = readInfo(md.utils.unescapeAll(token.info), token.content, (message) => wrong.push([line, message]));
      token.meta = { code: info };
      blocks.push({ line, code: token.content, info });
    }
    for (const child of token.children ?? [])
      if (child.type === 'image' && !child.content.trim())
        advice.push([
          line + (child.map?.[0] ?? 0),
          `a picture needs a description, such as ![A green leaf](${child.attrGet('src')})`,
        ]);
    if (token.type !== 'heading_open') continue;
    const text = plain(tokens[at + 1]!.children!);
    const level = Number(token.tag.slice(1));
    if (level === 1 && titles++)
      advice.push([line, `"${text}" is a second title: only one heading can have a single "#"`]);
    if (level > above + 1)
      advice.push([
        line,
        `the heading "${text}" skips a level: "${'#'.repeat(above + 1)}" comes after "${'#'.repeat(above)}", not "${'#'.repeat(level)}"`,
      ]);
    above = level;
    if (!text) continue;
    const id = slug(text);
    token.attrSet('id', id);
    headings.push({ level, text, id });
  }
  return { front, tokens, headings, blocks, wrong, advice };
}

/** What a guide says about itself. */
export function read(
  source: string,
  markdown?: MarkdownHook,
): {
  title: string | undefined;
  description: string;
  headings: Heading[];
  /** What the search reads. */
  sections: Section[];
  home: boolean;
  blocks: Block[];
  /** What only `bspress check` tells: the page can be made as it is. */
  advice: Told[];
} {
  const { front, tokens, headings, blocks, advice } = parse(source, getMarkdown(markdown));
  const title = front.title ?? headings.find(({ level }) => level === 1)?.text;
  let { description = '' } = front;
  for (let at = 0; !description && at < tokens.length; at++)
    if (tokens[at]!.type === 'paragraph_open' && tokens[at]!.level === 0)
      description = plain(tokens[at + 1]!.children!);
  return { title, description, headings, sections: sectionsOf(tokens), home: front.home, blocks, advice };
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
        const { href, plain } = link(String(child.attrGet('href') ?? ''), at);
        child.attrs = href === undefined ? null : child.attrs;
        if (href !== undefined) child.attrSet('href', href);
        child.meta = { plain };
      } else if (child.type === 'image') {
        const { href, plain, width, height } = picture(String(child.attrGet('src') ?? ''), at);
        child.attrSet('src', href ?? '');
        child.meta = { plain };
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
function groupTabs(tokens: Token[], texts: Texts, escapeHtml: (text: string) => string): Token[] {
  const tabOf = (token: Token | undefined) => (token?.meta?.code as CodeInfo | undefined)?.tab;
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
    result.push(html('html_block', `<div class="code-tabs">\n${list}\n`), ...blocks, html('html_block', '</div>\n'));
  }
  return result;
}

/** Whether a text is links with words, and nothing else. Badges are pictures with a link. */
function isLinks({ children }: Token): boolean {
  let depth = 0;
  return (
    children?.[0]?.type === 'link_open' &&
    children.some(({ type, content }) => type !== 'image' && content.trim()) &&
    children.every(({ type, content }) => {
      depth += type === 'link_open' ? 1 : type === 'link_close' ? -1 : 0;
      return depth > 0 || type === 'link_close' || type === 'softbreak' || (type === 'text' && !content.trim());
    })
  );
}

/** What stands beside the words of a section. */
const SHOWN = /^(?:fence|code_block|table_open|(?:bullet|ordered)_list_open)$/;
const isPicture = (token: Token | undefined) =>
  !!token?.children?.length && token.children.every(({ type }) => type === 'image' || type === 'softbreak');

/**
 * Makes a section of each second heading of a first page. Its words come first. From the first code, example, table,
 * list or picture on, all stands in a box of its own, which has its place beside the words.
 */
function groupSections(tokens: Token[]): Token[] {
  const result: Token[] = [];
  const add = (markup: string) => result.push(html('html_block', markup));
  let state: '' | 'words' | 'shown' = '';
  for (const [at, token] of tokens.entries()) {
    const isStart = token.type === 'heading_open' && token.tag === 'h2' && token.level === 0;
    if (state && (isStart || token.type === 'footnotes_open')) {
      add('</div>\n</section>\n');
      state = '';
    }
    if (isStart) {
      add('<section>\n<div class="words">\n');
      state = 'words';
    } else if (state === 'words' && token.level === 0) {
      const isTabs = token.type === 'html_block' && token.content.startsWith('<div class="code-tabs">');
      if (isTabs || SHOWN.test(token.type) || (token.type === 'paragraph_open' && isPicture(tokens[at + 1]))) {
        add('</div>\n<div class="shown">\n');
        state = 'shown';
      }
    }
    result.push(token);
  }
  if (state) add('</div>\n</section>\n');
  return result;
}

/** A guide as HTML, and as Markdown with only what that shows. */
export async function render(source: string, options: RenderOptions): Promise<{ html: string; markdown: string }> {
  const md = getMarkdown(options.markdown);
  const { front, tokens, blocks, wrong } = parse(source, md);
  const { colours, texts, example, problem } = options;
  for (const [line, message] of wrong) problem(line, message);
  resolve(tokens, options);
  const markdown = write(tokens);
  const live = blocks.filter(({ info }) => info.live);
  const shown = new Map(live.map(({ line, info }, at) => [info, { ...example(line), number: at + 1 }]));

  for (const [at, token] of tokens.entries()) {
    if (front.home && token.type === 'paragraph_open' && token.level === 0 && isLinks(tokens[at + 1]!))
      token.attrSet('class', 'action');
    if (token.type === 'fence') {
      await colours.load((token.meta!.code as CodeInfo).language);
    } else if (token.type === 'code_block') token.meta = { code: readInfo('', '', () => {}) };
    else if (/^t[hd]_open$/.test(token.type) && token.attrs)
      token.attrs = [['class', `align-${String(token.attrGet('style')).replace('text-align:', '')}`]];
  }

  const draw = (list: Token[], at: number) => {
    const info = list[at]!.meta!.code as CodeInfo;
    return drawCode(md, list[at]!.content, info, options, shown.get(info));
  };
  const renderer = Object.assign(Object.create(md.renderer) as typeof md.renderer, {
    rules: { ...md.renderer.rules, fence: draw, code_block: draw },
  });
  const all = groupTabs(tokens, texts, md.utils.escapeHtml);
  return { markdown, html: renderer.render(front.home ? groupSections(all) : all, md.options, { texts }) };
}
