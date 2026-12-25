import type { MarkdownIt, StateBlock, StateInline } from 'markdown-it';

type Env = Record<string | symbol, unknown>;
const OPEN = '<!--';
const CLOSE = '-->';

/** The end of the comment that starts at a place, or -1. Many starts with one end are looked up once. */
function findEnd(env: Env, src: string, start: number): number {
  const last = env.commentEnd as { src: string; from: number; at: number } | undefined;
  // `<!-->` is a whole comment.
  const from = start + 2;
  if (last?.src === src && from >= last.from && (last.at < 0 || from <= last.at))
    return last.at < 0 ? -1 : last.at + CLOSE.length;
  const at = src.indexOf(CLOSE, from);
  env.commentEnd = { src, from, at };
  return at < 0 ? -1 : at + CLOSE.length;
}

/** Comments that start a line, also with empty lines in them. */
function block(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const { src, env, bMarks, eMarks, tShift, sCount, blkIndent } = state;
  if (sCount[startLine]! - blkIndent >= 4) return false;
  let line = startLine;
  let at = bMarks[line]! + tShift[line]!;
  if (!src.startsWith(OPEN, at)) return false;
  // Where the list or the quote around it stopped an earlier one.
  const stop = env.commentStop as { line: number; indent: number; end: number } | undefined;
  while (src.startsWith(OPEN, at)) {
    const end = findEnd(env, src, at);
    if (end < 0 || (stop?.end === end && line < stop.line && blkIndent >= stop.indent)) return false;
    while (eMarks[line]! < end) {
      line++;
      if (line < endLine && (sCount[line]! >= blkIndent || state.isEmpty(line))) continue;
      env.commentStop = { line, indent: blkIndent, end };
      return false;
    }
    at = Math.min(state.skipSpaces(end), eMarks[line]!);
  }
  if (at < eMarks[line]!) {
    // A text stands after it. On the first line that is a paragraph, and `inline` takes the comment out.
    if (line === startLine) return false;
    if (silent) return true;
    // The rest of the last line is read as a line of its own.
    bMarks[line] = at;
    tShift[line] = 0;
    sCount[line] = blkIndent;
    state.line = line;
    return true;
  }
  if (!silent) state.line = line + 1;
  return true;
}

function inline(state: StateInline): boolean {
  if (!state.src.startsWith(OPEN, state.pos)) return false;
  const end = findEnd(state.env, state.src, state.pos);
  if (end < 0 || end > state.posMax) return false;
  state.pos = end;
  return true;
}

/** Leaves `<!-- -->` out, as GitHub does. In code it is never seen here. One without an end stays a text. */
export function comments(md: MarkdownIt): void {
  md.block.ruler.before('html_block', 'comment', block, { alt: ['paragraph', 'reference', 'blockquote'] });
  md.inline.ruler.before('html_inline', 'comment', inline);
}
