import type { MarkdownIt, StateCore, Token } from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import { html } from './html.js';

const NOTE = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i;
const TASK = /^\[([ x])\][ \t]+(?=\S)/i;

/** `> [!NOTE]`: the quote of these tokens becomes a note. GitHub knows them only outside lists and other quotes. */
function note(state: StateCore, at: number): void {
  const { tokens } = state;
  const quote = tokens[at]!;
  const text = tokens[at + 2];
  const kind = NOTE.exec(text?.content ?? '')?.[1]?.toLowerCase();
  if (quote.level !== 0 || !text || tokens[at + 1]!.type !== 'paragraph_open' || !kind) return;
  let end = at;
  while (tokens[end]!.type !== 'blockquote_close' || tokens[end]!.level !== 0) end++;
  const alone = NOTE.exec(text.content)![0].length === text.content.length;
  // Nothing but the mark.
  if (alone && end === at + 4) return;
  quote.tag = tokens[end]!.tag = 'div';
  quote.attrs = [
    ['class', `note note-${kind}`],
    ['role', 'note'],
  ];
  const title = Object.assign(html('html_block', ''), { type: 'note_title', meta: { kind } });
  text.content = text.content.replace(NOTE, '');
  if (text.map) text.map = [text.map[0] + 1, text.map[1]];
  tokens.splice(at + 1, alone ? 3 : 0, title);
}

/** `- [x] text`: the text gets a box, which stands in its label so that it has a name. */
function task(tokens: Token[], at: number): void {
  if (tokens[at + 1]!.type !== 'paragraph_open') return;
  const text = tokens[at + 2]!;
  const mark = TASK.exec(text.content)?.[1];
  if (!mark) return;
  text.content = text.content.replace(TASK, '');
  text.meta = { box: `<input type="checkbox" class="checkbox" disabled${mark === ' ' ? '' : ' checked'}>` };
}

export function github(md: MarkdownIt): void {
  md.renderer.rules.note_title = (tokens, at, _options, env) => {
    const text = (env!.texts as Texts)[tokens[at]!.meta!.kind as 'note'];
    return `<p class="note-title">${md.utils.escapeHtml(text)}</p>\n`;
  };
  md.core.ruler.before('inline', 'github', (state) => {
    // `tokens` grows by a title now and then.
    for (let at = 0; at < state.tokens.length; at++) {
      const { type } = state.tokens[at]!;
      if (type === 'blockquote_open') note(state, at);
      else if (type === 'list_item_open') task(state.tokens, at);
    }
  });
  md.core.ruler.after('inline', 'github_boxes', (state) => {
    for (const { meta, children } of state.tokens) {
      if (!meta?.box) continue;
      children!.unshift(html('html_inline', `<label>${meta.box} `));
      children!.push(html('html_inline', '</label>'));
    }
  });
}
