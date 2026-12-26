import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Renderable } from '@brishstack/js';
import { loadConfigFromFile } from 'vite';
import { asNamed, decode, isInside, realPath, toAddress, toPath } from '../address.js';
import { fail, OURS } from '../fail.js';
import { pictureSize, pictureType, type Size } from '../pages/picture.js';
import { parts } from '../theme/index.js';
import { type Texts, textsFor } from '../theme/texts.js';
import type { Part, Parts } from '../theme/view.js';
import { checkConfig } from './check.js';
import type { Language, NavLink, SharedPicture, SideGroup, Words } from './define.js';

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
  nav: NavLink[];
  /** The file with the values of the theme. */
  theme: string | undefined;
  /** What other sites show beside a link. */
  picture: SitePicture | undefined;
  parts: Parts;
  /** The settings file, what it imports, the theme file and the picture. */
  files: string[];
}
export interface SitePicture extends Size {
  file: string;
  data: Uint8Array;
  /** The end of its name. */
  type: string;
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

/** The picture for other sites, or what is wrong with it. */
function readPicture({ from, text }: SharedPicture, folder: string): SitePicture | string {
  const file = resolve(folder, from);
  const type = pictureType(file);
  if (!type || ['svg', 'avif'].includes(type))
    return ' must be a PNG, JPEG, GIF or WebP file, which other sites can show';
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return `: there is no file "${from}"`;
  const named = toPath(relative(folder, asNamed(folder, file)));
  if (named !== toPath(relative(folder, file)))
    return `: "${from}" is named "${named}". Capitals matter on most servers`;
  const data = readFileSync(file);
  const size = pictureSize(data, type);
  return size ? { ...size, file, data, type, text } : `: the size of "${from}" cannot be read`;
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

  const picture = config.picture && readPicture(config.picture, folder);
  if (typeof picture === 'string') fail(`${file}: "picture.from"${picture}`);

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
    nav: config.nav ?? [],
    theme,
    picture,
    parts: { ...parts, ...own },
    files: [...loaded.dependencies, ...[theme, picture?.file].filter((each) => each !== undefined)],
  };
}
