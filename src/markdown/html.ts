import markdownIt, { type Token } from 'markdown-it';

/** A token that is our own HTML. Text in it must be escaped. */
export function html(type: 'html_block' | 'html_inline', content: string): Token {
  return Object.assign(new markdownIt.Token(type, '', 0), { content });
}
