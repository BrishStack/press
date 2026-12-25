import type { MarkdownIt, Token } from 'markdown-it';

/** Tells every link and picture how many lines below the start of its text it stands, in `map`. */
export function lines(md: MarkdownIt): void {
  md.inline.State = class extends md.inline.State {
    #at = 0;
    #line = 0;

    override push(type: string, tag: string, nesting: -1 | 0 | 1): Token {
      const token = super.push(type, tag, nesting);
      if (type !== 'link_open' && type !== 'image') return token;
      if (this.pos < this.#at) this.#at = this.#line = 0;
      for (; this.#at < this.pos; this.#at++) if (this.src[this.#at] === '\n') this.#line++;
      token.map = [this.#line, this.#line + 1];
      return token;
    }
  };
}
