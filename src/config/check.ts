import { decode } from '../address.js';
import { parts } from '../theme/index.js';
import { english } from '../theme/texts.js';
import type { Config } from './define.js';

/** Throws when a value is not what the setting of this name takes. */
type Check = (value: unknown, name: string) => void;

const wrong = (name: string, message: string): never => {
  throw new Error(`"${name}" ${message}`);
};
const join = (name: string, key: string) => (name ? `${name}.${key}` : key);

const text: Check = (value, name) => {
  if (typeof value !== 'string') wrong(name, 'must be a text');
};

const address: Check = (value, name) => {
  text(value, name);
  const path = value as string;
  const parts = decode(path).split('/');
  if (!path.startsWith('/')) wrong(name, 'must start with "/"');
  if (path.startsWith('//') || /[?#\\]/.test(path) || parts.some((part) => /^\.\.?$/.test(part) || part.includes('\0')))
    wrong(name, 'must be an address without "..", "//", "?", "#", "\\" or "%00"');
  const first = parts.find(Boolean) ?? '';
  if (/^\.(?:git|bspress(?:-new)?)$/i.test(first)) wrong(name, `cannot start with "/${first}"`);
};

const part: Check = (value, name) => {
  if (typeof value !== 'function') wrong(name, 'must be a function that draws the part');
};

const hook: Check = (value, name) => {
  if (typeof value !== 'function') wrong(name, 'must be a function');
};

const isWeb = (value: string) => /^https?:\/\//.test(value) && URL.canParse(value);

const site: Check = (value, name) => {
  text(value, name);
  if (!isWeb(value as string) || new URL(value as string).href !== `${new URL(value as string).origin}/`)
    wrong(name, 'must be the start of an address, such as "https://docs.example.com". What comes after it is "base"');
};

const target: Check = (value, name) => {
  text(value, name);
  if (!/^\/(?!\/)/.test(value as string) && !isWeb(value as string))
    wrong(name, 'must be an address of this site, or start with "https://"');
};

const edit: Check = (value, name) => {
  text(value, name);
  if (!isWeb(value as string) || !(value as string).includes(':path'))
    wrong(name, 'must be an address with ":path" in it, such as "https://github.com/me/tea/edit/main/docs/:path"');
};

const list =
  (item: Check): Check =>
  (value, name) => {
    if (!Array.isArray(value)) wrong(name, 'must be a list');
    for (const [at, each] of (value as unknown[]).entries()) item(each, `${name}[${at}]`);
  };

function entries(value: unknown, name: string): [string, unknown][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) wrong(name, 'must be an object');
  return Object.entries(value as object);
}

const record =
  (key: Check, item: Check): Check =>
  (value, name) => {
    for (const [each, inner] of entries(value, name)) {
      key(each, join(name, each));
      item(inner, join(name, each));
    }
  };

const object =
  (shape: Record<string, Check>, needed: string[] = []): Check =>
  (value, name) => {
    const given = entries(value, name).filter(([, inner]) => inner !== undefined);
    for (const [key, inner] of given) {
      if (!Object.hasOwn(shape, key))
        throw new Error(`there is no setting "${join(name, key)}". There are: ${Object.keys(shape).join(', ')}`);
      shape[key]!(inner, join(name, key));
    }
    for (const key of needed) if (!given.some(([each]) => each === key)) wrong(join(name, key), 'is missing');
  };

const language: Check = (code, name) => {
  try {
    new Intl.Locale(code as string);
  } catch {
    wrong(name, 'is not the code of a language, such as "en" or "pt-BR"');
  }
};

const texts = object(Object.fromEntries(Object.keys(english).map((name) => [name, text])));

const flag: Check = (value, name) => {
  if (typeof value !== 'boolean') wrong(name, 'must be true or false');
};

const words: Check = (value, name) => {
  if (typeof value === 'string') return;
  if (typeof value !== 'object') wrong(name, 'must be a text, or one for each language');
  record(language, text)(value, name);
  if (!Object.keys(value as object).length) wrong(name, 'must have a text');
};

const shape = object({
  title: text,
  site,
  base: address,
  sources: list(object({ from: text, at: address, edit, without: list(text) }, ['from', 'at'])),
  side: record(address, list(object({ text: words, pages: list(text) }, ['text', 'pages']))),
  languages: record(language, object({ name: text, from: text, texts }, ['name'])),
  moved: record(address, target),
  notice: words,
  updated: flag,
  softNav: flag,
  nav: list(object({ text: words, to: target }, ['text', 'to'])),
  theme: text,
  icon: text,
  script: text,
  codeTheme: object({ light: text, dark: text }, ['light', 'dark']),
  picture: object({ from: text, text: words }, ['from', 'text']),
  parts: object(Object.fromEntries(Object.keys(parts).map((name) => [name, part]))),
  markdown: hook,
  head: hook,
  onBuilt: hook,
});

/** Throws when the settings cannot be used, and names the one that is wrong. */
export function checkConfig(value: unknown): asserts value is Config {
  shape(value, '');
  const { sources, languages, moved, picture, site } = value as Config;
  if (picture && !site) wrong('picture', 'needs "site" too: other sites ask for its whole address');
  if (sources?.length === 0) wrong('sources', 'must name at least one folder');
  if (moved && '/' in moved) wrong('moved./', 'is the first page, which cannot move');
  if (!languages) return;
  const all = Object.entries(languages);
  if (!all.length) wrong('languages', 'must have at least one language');
  const folders = new Map<string, string>();
  for (const [at, [code, { from }]] of all.entries()) {
    const name = `languages.${code}`;
    if (at === 0 && from !== undefined)
      wrong(name, 'is the first language: its guides stand outside, without a "from"');
    if (at === 0) continue;
    if (from === undefined) wrong(`${name}.from`, 'is missing');
    // Plain names only, so that the start of a path tells the language.
    if (!/^[^/\\]+(?:\/[^/\\]+)*$/.test(from!) || from!.split('/').some((part) => part.startsWith('.')))
      wrong(`${name}.from`, 'must be a folder inside the sources, such as "bn"');
    const folder = from!.normalize('NFC').toLowerCase();
    if (folders.has(folder)) wrong(`${name}.from`, `is the folder of "${folders.get(folder)}"`);
    folders.set(folder, code);
  }
}
