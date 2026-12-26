import type { MarkdownIt } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import { scroller } from './scroller.js';

/** A wide table scrolls in a box of its own. A heading without a text, which would head nothing, is a plain cell. */
export function tables(md: MarkdownIt): void {
  md.core.ruler.push('empty_headings', ({ tokens }) => {
    for (const [at, token] of tokens.entries())
      if (
        token.type === 'th_open' &&
        tokens[at + 1]!.children!.every((each) => each.type === 'text' && !each.content.trim())
      )
        token.tag = tokens[at + 2]!.tag = 'td';
  });
  md.renderer.rules.table_open = (_tokens, _at, _options, env) =>
    `<div class="table-box"${scroller(md.utils.escapeHtml((env!.texts as Texts).table))}>\n<table>\n`;
  md.renderer.rules.table_close = () => '</table>\n</div>\n';
}
