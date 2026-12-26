import type { Token } from 'markdown-it';
import { hidesCode } from './sections.js';

/** Signs that would mean something in Markdown get a `\` before them. Those that cannot stay as they are. */
export function escapeText(text: string): string {
  return text
    .replace(/\\(?![\w ])|[`]|(?<!(?:^| ))\*|\*(?! )|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|~(?=~)|(?<=~)~/gu, '\\$&')
    .replace(/<(?=[a-z/!?])|&(?=#?\w+;)|\[(?=[\^!])|\](?=\()/gi, '\\$&');
}

/** The same for signs that mean something at the start of a line only. */
const escapeLines = (text: string) =>
  text
    .replace(/^([ \t]*)(?=#{1,6}(?:\s|$)|>|[*+-](?:\s|$)|[-=:|][-=:|\s]*$)/gm, '$1\\')
    .replace(/^([ \t]*\d{1,9})([.)])(?=\s|$)/gm, '$1\\$2')
    .replace(/^([ \t]*\[\^\d+\]):/gm, '$1\\:');

/** An address as it stands after a link. */
export const inLink = (address: string) => (!address || /[\s()]/.test(address) ? `<${address}>` : address);

const about = (token: Token, name: string) => {
  const address = String((token.meta?.plain as string | undefined) ?? token.attrGet(name) ?? '').replace(
    /&(?=#?\w+;)/g,
    '\\&',
  );
  const title = token.attrGet('title');
  return `(${inLink(address)}${title ? ` "${String(title).replace(/["\\]|&(?=#?\w+;)/g, '\\$&')}"` : ''})`;
};

/** More of these signs than stand together anywhere in the code. */
const around = (text: string, least: number) =>
  '`'.repeat(Math.max(least, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));

/** Code between as many signs as it needs. */
function code(text: string): string {
  const signs = around(text, 1);
  const space = /^`|`$|^ .*[^ ].* $/s.test(text) ? ' ' : '';
  return signs + space + text + space + signs;
}

/** The text of a line. What is our own HTML has no place in it. */
function inline(tokens: Token[], isLabel = false): string {
  let text = '';
  const links: Token[] = [];
  let last = '';
  for (const token of tokens) {
    const { type, content, markup, meta, children } = token;
    // What a comment kept apart. Without one the signs of both would be read as one.
    if (/^(?:em|strong|s)_open|^code/.test(type) && /_close$|^code/.test(last) && text.endsWith(markup[0]!))
      text += '<!-- -->';
    // Some texts are empty.
    if (type !== 'text' || content) last = type;
    if (type === 'text') {
      const part = escapeText(content);
      text += isLabel || links.length ? part.replace(/(?<!\\)[[\]]/g, '\\$&') : part;
    }
    if (type === 'code_inline') text += code(content);
    else if (type === 'softbreak') text += '\n';
    else if (type === 'hardbreak') text += '\\\n';
    else if (type === 'footnote_ref') text += `[^${meta!.number}]`;
    else if (type === 'image') text += `![${inline(children ?? [], true)}]${about(token, 'src')}`;
    else if (type === 'link_open') {
      links.push(token);
      // Else it would be a picture.
      text = `${text.replace(/!$/, '\\!')}[`;
    } else if (type === 'link_close') text += `]${about(links.pop()!, 'href')}`;
    else if (/^(?:em|strong|s)_/.test(type)) text += markup;
  }
  return text;
}

/** The words after a code block that its page shows. Its file has a name of its own, or that of the one it is from. */
function infoOf(info: string): string {
  const words = info.match(/(?:[^\s"]|"[^"]*"|")+/g) ?? [];
  const hasName = words.slice(1).some((word) => !/^(?:[\w-]+=|live$)/.test(word));
  return words
    .filter((word) => !/^(?:check=|height=|live(?:=|$))/.test(word) && !(hasName && word.startsWith('from=')))
    .map((word) => word.replace(/^from=/, ''))
    .join(' ');
}

/** A text of several lines. A `[` at its start could be that of a task, or of an address for other links. */
function paragraph(children: Token[]): string {
  const first = children.find(({ type, content }) => type !== 'softbreak' && (type !== 'text' || content.trim()));
  const text = escapeLines(inline(children).trimStart());
  return first?.type === 'text' ? text.replace(/^(?=\[)/, '\\') : text;
}

const indent = (text: string, start: string, rest: string) =>
  text
    .split('\n')
    .map((line, at) => (at ? (line || rest.trim() ? rest : '') : start) + line)
    .map((line, at) => (at && line === rest ? line.trimEnd() : line))
    .join('\n');

/** The other sign for a list, for one right after another. */
const OTHER: Record<string, string> = { '-': '*', '*': '-', '+': '-', '.': ')', ')': '.' };

/**
 * A guide as Markdown again. It is made from what the page is made from, not from the file: so what the page leaves out,
 * such as comments, cannot be in it, and each link leads to its place in the site.
 */
export function write(tokens: Token[]): string {
  let at = 0;

  function list(open: Token, before: string | undefined): [text: string, sign: string] {
    const isOrdered = open.type === 'ordered_list_open';
    const sign = before === open.markup ? OTHER[open.markup]! : open.markup;
    const items: string[] = [];
    let number = Number(open.attrGet('start') ?? 1);
    let isTight = false;
    while (tokens[at]!.type === 'list_item_open') {
      at++;
      const item = blocks('list_item_close');
      isTight ||= item.isTight;
      const start = isOrdered ? `${number++}${sign} ` : `${sign} `;
      // Right after a text, the sign of an empty one would be read as a part of that.
      items.push(indent(item.text || '<!-- -->', start, ' '.repeat(start.length)).trimEnd());
    }
    // The end of the list.
    at++;
    return [items.join(isTight ? '\n' : '\n\n'), sign];
  }

  function table(): string {
    const rows: string[][] = [];
    let line = '';
    for (; tokens[at]!.type !== 'table_close'; at++) {
      const token = tokens[at]!;
      if (token.type === 'tr_open') rows.push([]);
      else if (token.type === 'inline') rows.at(-1)!.push(inline(token.children!).replaceAll('|', '\\|'));
      else if (token.type === 'th_open') {
        const [, side = ''] = /text-align:(\w+)/.exec(String(token.attrGet('style'))) ?? [];
        line += `| ${/left|center/.test(side) ? ':' : ''}---${/right|center/.test(side) ? ':' : ''} `;
      }
    }
    at++;
    const [head, ...rest] = rows.map((cells) => `| ${cells.join(' | ')} |`);
    return [head, `${line}|`, ...rest].join('\n');
  }

  function blocks(end?: string): { text: string; isTight: boolean } {
    let text = '';
    let isTight = false;
    let last = '';
    let sign: string | undefined;
    for (; at < tokens.length && tokens[at]!.type !== end; ) {
      const token = tokens[at++]!;
      const { type, markup, content, meta } = token;
      let part: string | undefined;
      let next: string | undefined;
      if (type === 'heading_open') {
        const { children } = tokens[at]!;
        const line = inline(children!);
        // Only an underlined one can have several lines. With a `|` it could be read as a table.
        if (line.includes('\n') && !line.includes('|'))
          part = `${paragraph(children!)}\n${token.tag === 'h1' ? '===' : '---'}`;
        else
          part =
            `${'#'.repeat(Number(token.tag.slice(1)))} ${line.replace(/\\?\n/g, ' ').replace(/(?<=^|\s)#+$/, '\\$&')}`.trimEnd();
        at += 2;
      } else if (type === 'paragraph_open') {
        const { children, meta: box } = tokens[at]!;
        isTight ||= token.hidden;
        const line = paragraph(children!);
        part = box?.box ? `[${/ checked/.test(String(box.box)) ? 'x' : ' '}] ${line}` : line;
        at += 2;
      } else if (type === 'fence') {
        // An example whose code the page does not show.
        if (hidesCode(token)) continue;
        const signs = markup.startsWith('`') ? around(content, markup.length) : markup;
        part = `${signs}${infoOf(token.info)}\n${content.replace(/(?<!\n)$/, content && '\n')}${signs}`;
      } else if (type === 'code_block') {
        const signs = around(content, 4);
        part = `${signs}\n${content.replace(/\n?$/, '\n')}${signs}`;
      }
      // Not a sign that could be that of a list.
      else if (type === 'hr') part = '___';
      else if (type === 'table_open') part = table();
      else if (/^(?:bullet|ordered)_list_open$/.test(type)) [part, next] = list(token, sign);
      else if (type === 'blockquote_open') part = indent(blocks('blockquote_close').text, '> ', '> ');
      else if (type === 'note_title') part = `[!${String(meta!.kind).toUpperCase()}]`;
      else if (type === 'html_block' && meta?.footnote) {
        part = indent(blocks('html_block').text, `[^${meta.footnote}]: `, '    ');
      }
      // Nothing is left of a comment that stands alone.
      if (!part) continue;
      const isNear = last === 'note_title' ? type === 'paragraph_open' : isTight && type !== 'paragraph_open';
      text += (text && (isNear ? '\n' : '\n\n')) + part;
      last = type;
      sign = next;
    }
    at++;
    return { text, isTight };
  }

  return `${blocks().text}\n`;
}
