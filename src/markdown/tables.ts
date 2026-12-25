import type { MarkdownIt } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import { scroller } from './scroller.js';

/** A wide table scrolls in a box of its own. */
export function tables(md: MarkdownIt): void {
  md.renderer.rules.table_open = (_tokens, _at, _options, env) =>
    `<div class="table-box"${scroller(md.utils.escapeHtml((env!.texts as Texts).table))}>\n<table>\n`;
  md.renderer.rules.table_close = () => '</table>\n</div>\n';
}
