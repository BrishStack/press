const NAME = /^[\w-]+:(?:\s|$)/;
const LINE = /^(?:[\w-]+:(?:\s|$)|\s|- |#|$)/;

export interface Front {
  title?: string;
  description?: string;
  /** Whether it is drawn as the first page of a site. */
  home: boolean;
  /** Lines whose value cannot be read, and why. */
  wrong: [line: number, message: string][];
  /** The guide with empty lines in place of the front matter, so that every other line keeps its number. */
  body: string;
}

/** One value on one line, with or without quotes. `undefined` when it is of another kind. */
function readValue(text: string): string | undefined {
  const [, double, single] = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')\s*(?:#.*)?$/.exec(text) ?? [];
  if (double !== undefined) return double.replace(/\\(.)/g, '$1');
  if (single !== undefined) return single.replaceAll("''", "'");
  if (/^["'>|[{&*!]/.test(text)) return undefined;
  const comment = text.search(/(?:^|\s)#/);
  return (comment < 0 ? text : text.slice(0, comment)).trimEnd();
}

/**
 * Takes `title`, `description` and `home` out of the block between two `---` at the top. Other names are left alone.
 * shortcut: one line for each value, all that these need; a YAML package when a setting needs more.
 */
export function readFront(source: string): Front {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const front: Front = { home: false, wrong: [], body: text };
  if (lines[0]?.trimEnd() !== '---') return front;
  const end = lines.findIndex((line, at) => at > 0 && line.trimEnd() === '---');
  // Two lines across the page with text between them are no front matter.
  const inside = lines.slice(1, end);
  if (end < 0 || !inside.some((line) => NAME.test(line)) || !inside.every((line) => LINE.test(line))) return front;
  for (let at = 1; at < end; at++) {
    const [, name, raw] = /^(title|description|home):\s(.*)$/s.exec(lines[at]!) ?? [];
    if (!name || !raw?.trim()) continue;
    const value = readValue(raw.trim());
    if (name === 'home') {
      front.home = value === 'true';
      if (!/^(?:true|false)$/.test(value ?? '')) front.wrong.push([at + 1, '"home" can only be true or false']);
    } else if (value === undefined) front.wrong.push([at + 1, `write "${name}" as text on one line`]);
    else if (value) front[name as 'title' | 'description'] = value;
  }
  front.body = '\n'.repeat(end + 1) + lines.slice(end + 1).join('\n');
  return front;
}
