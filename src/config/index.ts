import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Renderable } from '@brishstack/js';
import { loadConfigFromFile } from 'vite';
import { asNamed, decode, isInside, realPath, toAddress, toPath } from '../address.js';
import { fail, OURS } from '../fail.js';
import { pictureSize, pictureType, type Size } from '../pages/picture.js';
import type { CodeThemes, VSCodeTheme } from '../markdown/colours.js';
import { parts } from '../theme/index.js';
import { type Texts, textsFor } from '../theme/texts.js';
import type { Part, Parts } from '../theme/view.js';
import { checkConfig } from './check.js';
import type {
  HeadHook,
  Language,
  MarkdownHook,
  NavLink,
  OnBuiltHook,
  SharedPicture,
  SideGroup,
  Words,
} from './define.js';

/** The settings of a site, checked and with nothing left out. */
export interface Settings {
  /** The folder of the settings file. */
  folder: string;
  /** The name of the settings file, when there is one. */
  file: string | undefined;
  title: string | undefined;
  /** Without a `/` at its end. Empty when nobody said where the site will be. */
  site: string;
  /** Starts and ends with `/`. */
  base: string;
  sources: SiteSource[];
  side: Record<string, SideGroup[]>;
  /** The first one has no folder. */
  languages: SiteLanguage[];
  moved: Record<string, string>;
  notice: Words | undefined;
  updated: boolean;
  softNav: boolean;
  nav: NavLink[];
  icon: SiteFile | undefined;
  script: SiteFile | undefined;
  /** The file with the values of the theme. */
  theme: string | undefined;
  codeTheme: CodeThemes | undefined;
  /** What other sites show beside a link. */
  picture: SitePicture | undefined;
  parts: Parts;
  markdown: MarkdownHook | undefined;
  head: HeadHook | undefined;
  onBuilt: OnBuiltHook | undefined;
  /** The settings file, what it imports, the theme file, the icon, the script and the picture. */
  files: string[];
}
export interface SiteFile {
  file: string;
  data: Uint8Array;
  /** The end of its name. */
  type: string;
}
export interface SitePicture extends SiteFile, Size {
  text: Words;
}
export interface SiteLanguage {
  code: string;
  name: string;
  from: string | undefined;
  texts: Texts;
}
export interface SiteSource {
  from: string;
  at: string;
  edit: string | undefined;
  without: string[];
}

const ENGLISH: Record<string, Language> = { en: { name: 'English' } };
/** The names that a settings file can have. */
export const NAMES = ['press.config.ts', 'press.config.js', 'press.config.mjs'];
const isFolder = (path: string) => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Whether a folder has another in it, by exactly this name: some disks find one with other capitals too. */
const hasFolder = (folder: string, [name, ...rest]: string[]): boolean =>
  !name ||
  (readdirSync(folder, { withFileTypes: true }).some((entry) => entry.isDirectory() && entry.name === name) &&
    hasFolder(join(folder, name), rest));

/** Press itself, which is not where a mistake in the settings is. */
const OWN = fileURLToPath(new URL('..', import.meta.url));

/** What went wrong, and where in the user's own files: ` (press.config.ts:4)`. */
function tell(reason: unknown, folder: string): string {
  if (!(reason instanceof Error)) return String(reason);
  for (const [, file, line] of reason.stack?.matchAll(/(?:\(|at |file:\/\/)((?:[a-z]:)?[\\/][^()]*?):(\d+):\d+/gi) ??
    [])
    if (existsSync(file!) && !isInside(OWN, file!) && !/[\\/]node_modules[\\/]/.test(file!))
      return `${reason.message} (${relative(realPath(folder), file!)}:${line})`;
  return reason.message;
}

/** Runs the settings file. Vite does it, as for its own: TypeScript works in every Node, also with imports. */
async function load(folder: string, name: string) {
  const env = { command: 'build', mode: 'production' } as const;
  // Vite puts all in one file. With this, an error names the line in the file as it was written.
  process.setSourceMapsEnabled(true);
  try {
    return (await loadConfigFromFile(env, join(folder, name), folder, 'silent'))!;
  } catch (error) {
    fail(`${name} could not be read: ${tell(error, folder)}`, error);
  }
}

const isPlain = (value: unknown) => {
  const from = value !== null && typeof value === 'object' && Object.getPrototypeOf(value);
  return from === null || from === Object.prototype;
};

/** A part from the settings, which is named when it goes wrong. */
function named(part: Part, where: string, folder: string): Part {
  return (view) => {
    let drawn: Renderable;
    let kind = '';
    try {
      drawn = part(view);
      if (drawn === undefined) kind = 'undefined';
      while (typeof drawn === 'function') drawn = drawn();
    } catch (reason) {
      // A part inside this one, which has its name already.
      if (reason instanceof Error && reason.message.startsWith(OURS)) throw reason;
      fail(`${where}: ${tell(reason, folder)}`, reason);
    }
    for (const each of ([drawn] as unknown[]).flat(Number.POSITIVE_INFINITY))
      if (each instanceof Promise) {
        kind = 'a promise';
        // It is refused already: that it fails later too is no news.
        each.catch(() => {});
      } else if (isPlain(each)) kind = 'an object';
    if (kind) fail(`${where} must give something to draw, not ${kind}. To draw nothing, give null`);
    return drawn;
  };
}

/** A file that the settings name, or what is wrong with it. */
function readFile(from: string, folder: string, type: string | undefined, isRight: boolean, what: string) {
  const file = resolve(folder, from);
  if (!type || !isRight) return ` must be ${what}`;
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return `: there is no file "${from}"`;
  const named = toPath(relative(folder, asNamed(folder, file)));
  if (named !== toPath(relative(folder, file)))
    return `: "${from}" is named "${named}". Capitals matter on most servers`;
  return { file, data: readFileSync(file) as Uint8Array, type };
}

/** The picture for other sites, or what is wrong with it. */
function readPicture({ from, text }: SharedPicture, folder: string): SitePicture | string {
  const type = pictureType(from);
  const isRight = type !== 'svg' && type !== 'avif';
  const read = readFile(from, folder, type, isRight, 'a PNG, JPEG, GIF or WebP file, which other sites can show');
  if (typeof read === 'string') return read;
  const size = pictureSize(read.data, read.type);
  return size ? { ...size, ...read, text } : `: the size of "${from}" cannot be read`;
}

/** The icon of the site, or what is wrong with it. */
function readIcon(from: string, folder: string): SiteFile | string {
  const type = pictureType(from);
  return readFile(from, folder, type, type === 'svg' || type === 'png', 'an SVG or PNG file');
}

const isColour = (value: unknown) =>
  typeof value === 'string' && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value);

/** A theme for code, or what is wrong with it. */
function readCodeTheme(from: string, folder: string): VSCodeTheme | string {
  const file = resolve(folder, from);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return `: there is no file "${from}"`;
  let theme: VSCodeTheme;
  try {
    theme = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return `: "${from}" is not JSON. Comments and commas at an end must go`;
  }
  if (!Array.isArray(theme?.tokenColors)) return `: "${from}" has no list "tokenColors", as a theme of VS Code has`;
  if ('include' in theme) return `: "${from}" has an "include". Write what is in that file here`;
  const colours = [theme.colors?.['editor.foreground'], ...theme.tokenColors.map((each) => each?.settings?.foreground)];
  const wrong = colours.find((each) => each !== undefined && !isColour(each));
  return wrong === undefined ? theme : `: "${from}" is wrong: "${wrong}" is not a colour such as "#224bb2"`;
}

/** Reads and checks the settings in a folder. */
export async function readConfig(folder: string): Promise<Settings> {
  const file = NAMES.find((name) => existsSync(join(folder, name)));
  const loaded = file ? await load(folder, file) : { config: {}, dependencies: [] };
  const config: unknown = loaded.config;
  if (!file && !isFolder(join(folder, 'docs'))) fail(`there is no folder "docs", and no press.config.ts, in ${folder}`);
  try {
    checkConfig(config);
  } catch (error) {
    fail(`${file}: ${(error as Error).message}`);
  }

  const sources = (config.sources ?? [{ from: 'docs', at: '/' }]).map(({ from, at, edit, without = [] }, index) => {
    const path = resolve(folder, from);
    if (!isFolder(path)) fail(`${file}: "sources[${index}].from": there is no folder "${from}"`);
    return { from: path, at: decode(at), edit, without };
  });
  const languages = Object.entries(config.languages ?? ENGLISH).map(([code, about]) => ({
    code,
    name: about.name,
    from: about.from,
    texts: textsFor(code, about.texts),
  }));
  for (const { code, from } of languages)
    if (from && !sources.some((source) => hasFolder(source.from, from.split('/'))))
      fail(`${file}: "languages.${code}.from": there is no folder "${from}" in any source`);

  const theme = config.theme === undefined ? undefined : resolve(folder, config.theme);
  if (theme && !statSync(theme, { throwIfNoEntry: false })?.isFile())
    fail(`${file}: "theme": there is no file "${config.theme}"`);

  const read = (key: 'light' | 'dark', from: string): VSCodeTheme => {
    const theme = readCodeTheme(from, folder);
    return typeof theme === 'string' ? fail(`${file}: "codeTheme.${key}"${theme}`) : theme;
  };
  const code = config.codeTheme;
  const codeTheme = code && { light: read('light', code.light), dark: read('dark', code.dark) };

  const picture = config.picture && readPicture(config.picture, folder);
  if (typeof picture === 'string') fail(`${file}: "picture.from"${picture}`);

  const icon = config.icon === undefined ? undefined : readIcon(config.icon, folder);
  if (typeof icon === 'string') fail(`${file}: "icon"${icon}`);

  const script =
    config.script === undefined
      ? undefined
      : readFile(
          config.script,
          folder,
          'js',
          config.script.endsWith('.js'),
          'a JavaScript file, with a name that ends in ".js"',
        );
  if (typeof script === 'string') fail(`${file}: "script"${script}`);

  if (config.softNav)
    try {
      createRequire(import.meta.url).resolve('@brishstack/router/package.json');
    } catch {
      fail(`${file}: "softNav" needs the router, which is not installed. Add it with: npm install @brishstack/router`);
    }

  const own = Object.fromEntries(
    Object.entries(config.parts ?? {}).map(([name, part]) => [name, named(part, `${file}: "parts.${name}"`, folder)]),
  );

  return {
    folder,
    file,
    title: config.title,
    site: config.site ? new URL(config.site).origin : '',
    base: toAddress(decode(config.base ?? '/')),
    sources,
    side: config.side ?? {},
    languages,
    moved: config.moved ?? {},
    notice: config.notice,
    updated: config.updated ?? false,
    softNav: config.softNav ?? false,
    nav: config.nav ?? [],
    icon,
    script,
    theme,
    codeTheme,
    picture,
    parts: { ...parts, ...own },
    markdown: config.markdown,
    head: config.head,
    onBuilt: config.onBuilt,
    files: [
      ...loaded.dependencies,
      ...[theme, icon?.file, script?.file, picture?.file].filter((each) => each !== undefined),
      ...Object.values(code ?? {}).map((each) => resolve(folder, each)),
    ],
  };
}
