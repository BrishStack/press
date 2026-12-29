import { renderIcon } from '@brishstack/icons';
import { check as checkIcon } from '@brishstack/icons/set';
import type { MarkdownIt } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import type { Colours } from './colours.js';
import { scroller } from './scroller.js';

type Mark = 'mark' | 'ins' | 'del';
const LINES: Record<string, Mark> = { mark: 'mark', add: 'ins', remove: 'del' };

/** The languages that TypeScript can check and a browser can run. */
export const isScript = (language: string) => /^[jt]sx?$/.test(language);

/** A code block of a guide. */
export interface Block {
  line: number;
  code: string;
  info: CodeInfo;
}

/** What a page needs to show a live example. */
export interface Shown {
  /** The address of its script, or of its page when it is in a frame. */
  src: string;
  /** The packages it was checked with, such as `ui 0.1.0`. Empty when it was not checked. */
  checked: string;
  /** For one in a frame: the address of the script to choose a device with. */
  device?: string;
}

/** What stands after the first three signs of a code block. */
export interface CodeInfo {
  language: string;
  file?: string;
  /** The file it is a copy of, as seen from the guide. */
  from?: string;
  /** Whether TypeScript looks at it. */
  check: boolean;
  tab?: string;
  /** Of a block in a row of tabs. */
  id?: string;
  /** Whether it is the one that shows at the start. */
  first?: boolean;
  marks: Map<number, Mark>;
  /** `only`: its code is not shown. */
  live?: { frame: boolean; only: boolean; height: number | undefined };
}

/**
 * Reads ` ```ts src/a.ts mark=1,3-5 tab="npm" `. GitHub looks at the first word only, so the same block looks right
 * there.
 */
export function readInfo(info: string, code: string, problem: (message: string) => void): CodeInfo {
  const [language = '', ...words] = info.match(/(?:[^\s"]|"[^"]*"|")+/g) ?? [];
  const result: CodeInfo = { language: language.toLowerCase(), marks: new Map(), check: true };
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
    } else if (key === 'from') {
      result.from = value;
      if (!value) problem('"from" must name a file, such as from=./button.tsx');
    } else if (key === 'check') {
      result.check = false;
      if (value !== 'no') problem('"check" can only be "check=no"');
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
        `there is no "${key || word}" for code. There are: the name of a file, from, mark, add, remove, tab, live, height, check`,
      );
  }
  if (live !== undefined) {
    if (!['live', 'frame', 'only'].includes(live)) problem('"live" can only be "live", "live=frame" or "live=only"');
    if (!isScript(result.language)) problem('"live" works with tsx, ts, jsx and js');
    result.live = { frame: live === 'frame', only: live === 'only', height };
    if (result.live.only && result.tab !== undefined) problem('"live=only" shows no code, so it cannot be a tab');
  }
  return result;
}

/**
 * A code block as HTML, with a line above it for its name and the copy button. Marked lines are elements of their own
 * kind, so they are not told by colour alone. A live example gets an empty place above it, for the browser script.
 */
export function drawCode(
  md: MarkdownIt,
  code: string,
  info: CodeInfo,
  { colours, texts }: { colours: Colours; texts: Texts },
  example?: Shown & { number: number },
): string {
  const { escapeHtml } = md.utils;
  const place = (name: string, { src, number, device = '' }: Shown & { number: number }) =>
    `<div class="${name}" role="group" aria-label="${escapeHtml(`${texts.example} ${number}`)}" data-live="${escapeHtml(src)}" data-failed="${escapeHtml(texts.failed)}"${info.live?.frame ? ` data-frame="${escapeHtml([texts.screen, texts.phone, texts.tablet, texts.laptop].join('|'))}" data-device="${escapeHtml(device)}"` : ''}${info.live?.height === undefined ? '' : ` data-height="${info.live.height}"`}></div>\n`;
  if (info.live?.only) return example ? place('run alone', example) : '';
  const { language, from, file = from, tab, id, first, marks } = info;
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
  // The one that is checked says so in place of its language.
  const quiet = example?.checked && file === undefined ? ' class="sr-only"' : '';
  const rest = file === undefined && tab !== undefined ? '' : `<span${quiet}>${name}</span>`;
  const checked = example?.checked
    ? `<span class="checked">${renderIcon(checkIcon, { size: '1rem' })}${escapeHtml(texts.checked.replace(':packages', () => example.checked))}</span>`
    : '';
  const data = id === undefined ? '' : ` id="${id}"${first ? ' data-shown' : ''}`;
  const run = example ? place('run', example) : '';
  // The script makes panels of those in tabs, which a figure cannot be. Nor can the caption stand in its middle.
  const [box, line] = id === undefined && !example ? ['figure', 'figcaption'] : ['div', 'div'];
  return `<${box} class="code"${data}>\n${run}<${line} class="caption">${own}${rest}${checked}</${line}>\n${pre}</${box}>\n`;
}
