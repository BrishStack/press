import type { MarkdownIt } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import type { Colours } from './colours.js';
import { scroller } from './scroller.js';

type Mark = 'mark' | 'ins' | 'del';
const LINES: Record<string, Mark> = { mark: 'mark', add: 'ins', remove: 'del' };

export interface Live {
  line: number;
  language: string;
  code: string;
  /** Whether it gets a page of its own. */
  frame: boolean;
  height: number | undefined;
}

/** What stands after the first three signs of a code block. */
export interface CodeInfo {
  language: string;
  file?: string;
  tab?: string;
  /** Of a block in a row of tabs. */
  id?: string;
  /** Whether it is the one that shows at the start. */
  first?: boolean;
  marks: Map<number, Mark>;
  live?: { frame: boolean; height: number | undefined };
}

/**
 * Reads ` ```ts src/a.ts mark=1,3-5 tab="npm" `. GitHub looks at the first word only, so the same block looks right
 * there.
 */
export function readInfo(info: string, code: string, problem: (message: string) => void): CodeInfo {
  const [language = '', ...words] = info.match(/(?:[^\s"]|"[^"]*"|")+/g) ?? [];
  const result: CodeInfo = { language: language.toLowerCase(), marks: new Map() };
  const count = code.replace(/\n$/, '').split('\n').length;
  let live: string | undefined;
  let height: number | undefined;

  for (const word of words) {
    const [, key = '', quoted] = /^(?:([\w-]+)=)?(.*)$/s.exec(word)!;
    const value = quoted!.replaceAll('"', '');
    if (word === 'live' || key === 'live') live = value;
    else if (key === 'height') {
      height = Number(value);
      if (!/^\d+$/.test(value)) problem('"height" must be a number, such as height=300');
    } else if (key === 'tab' && value) result.tab = value;
    else if (Object.hasOwn(LINES, key)) {
      if (!/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(value)) problem(`"${word}" must be lines, such as 1,3-5`);
      else
        for (const part of value.split(',')) {
          const [from = 0, to = from] = part.split('-').map(Number);
          if (from < 1 || to < from || to > count) {
            problem(`"${word}" names a line that is not there`);
            break;
          }
          for (let line = from; line <= to; line++) result.marks.set(line, LINES[key]!);
        }
    } else if (!key && value && !/[{}]/.test(word) && result.file === undefined) result.file = value;
    else
      problem(
        `there is no "${key || word}" for code. There are: the name of a file, mark, add, remove, tab, live, height`,
      );
  }
  if (live !== undefined) {
    if (live !== 'live' && live !== 'frame') problem('"live" can only be "live" or "live=frame"');
    result.live = { frame: live === 'frame', height };
  }
  return result;
}

/**
 * A code block as HTML, with a line above it for its name and the copy button. Marked lines are elements of their own
 * kind, so they are not told by colour alone.
 */
export function drawCode(md: MarkdownIt, code: string, info: CodeInfo, colours: Colours, texts: Texts): string {
  const { escapeHtml } = md.utils;
  const { language, file, tab, id, first, marks } = info;
  const lines = colours.lines(code.replace(/\n$/, ''), language).map((runs, at) => {
    const line = runs
      .map(({ text, name }) => (name ? `<span class="${name}">${escapeHtml(text)}</span>` : escapeHtml(text)))
      .join('');
    const mark = marks.get(at + 1);
    return mark ? `<${mark}>${line}</${mark}>` : line;
  });
  const type = language ? ` class="language-${escapeHtml(language)}"` : '';
  // Code runs from left to right on every page.
  const name = escapeHtml(file ?? tab ?? (language || texts.code));
  const pre = `<pre dir="ltr"${scroller(name)}><code${type}>${lines.join('\n')}</code></pre>\n`;
  // The row of tabs has the name of the tab already.
  const own = tab === undefined ? '' : `<span class="tab-name">${escapeHtml(tab)}</span>`;
  const rest = file === undefined && tab !== undefined ? '' : `<span>${name}</span>`;
  const data = id === undefined ? '' : ` id="${id}"${first ? ' data-shown' : ''}`;
  // The script makes panels of those in tabs, which a figure cannot be.
  const [box, line] = id === undefined ? ['figure', 'figcaption'] : ['div', 'div'];
  return `<${box} class="code"${data}>\n<${line} class="caption">${own}${rest}</${line}>\n${pre}</${box}>\n`;
}
