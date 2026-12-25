import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Renderable } from '@brishstack/js';
import { loadConfigFromFile } from 'vite';
import { decode, toAddress } from '../address.js';
import { fail, OURS } from '../fail.js';
import { parts } from '../theme/index.js';
import { type Texts, textsFor } from '../theme/texts.js';
import type { Part, Parts } from '../theme/view.js';
import { checkConfig } from './check.js';
import type { Language, NavLink, SideGroup } from './define.js';

/** The settings of a site, checked and with nothing left out. */
export interface Settings {
  /** The folder of the settings file. */
  folder: string;
  /** The name of the settings file, when there is one. */
  file: string | undefined;
  title: string | undefined;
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
  parts: Parts;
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
}

const ENGLISH: Record<string, Language> = { en: { name: 'English' } };
const NAMES = ['press.config.ts', 'press.config.js', 'press.config.mjs'];
const isFolder = (path: string) => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Whether a folder has another in it, by exactly this name: some disks find one with other capitals too. */
const hasFolder = (folder: string, [name, ...rest]: string[]): boolean =>
  !name ||
  (readdirSync(folder, { withFileTypes: true }).some((entry) => entry.isDirectory() && entry.name === name) &&
    hasFolder(join(folder, name), rest));

/** Runs the settings file. Vite does it, as for its own: TypeScript works in every Node, also with imports. */
async function load(folder: string, name: string): Promise<unknown> {
  const env = { command: 'build', mode: 'production' } as const;
  try {
    return (await loadConfigFromFile(env, join(folder, name), folder, 'silent'))?.config;
  } catch (error) {
    fail(`${name} could not be read: ${error instanceof Error ? error.message : error}`, error);
  }
}

const isPlain = (value: unknown) => {
  const from = value !== null && typeof value === 'object' && Object.getPrototypeOf(value);
  return from === null || from === Object.prototype;
};

/** A part from the settings, which is named when it goes wrong. */
function named(part: Part, where: string): Part {
  return (view) => {
    let drawn: Renderable;
    let kind = '';
    try {
      drawn = part(view);
      if (drawn === undefined) kind = 'undefined';
      while (typeof drawn === 'function') drawn = drawn();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      // A part inside this one, which has its name already.
      if (message.startsWith(OURS)) throw reason;
      fail(`${where}: ${message}`, reason);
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

/** Reads and checks the settings in a folder. */
export async function readConfig(folder: string): Promise<Settings> {
  const file = NAMES.find((name) => existsSync(join(folder, name)));
  const config = file ? await load(folder, file) : {};
  if (!file && !isFolder(join(folder, 'docs'))) fail(`there is no folder "docs", and no press.config.ts, in ${folder}`);
  try {
    checkConfig(config);
  } catch (error) {
    fail(`${file}: ${(error as Error).message}`);
  }

  const sources = (config.sources ?? [{ from: 'docs', at: '/' }]).map(({ from, at, edit }, index) => {
    const path = resolve(folder, from);
    if (!isFolder(path)) fail(`${file}: "sources[${index}].from": there is no folder "${from}"`);
    return { from: path, at: decode(at), edit };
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

  const own = Object.fromEntries(
    Object.entries(config.parts ?? {}).map(([name, part]) => [name, named(part, `${file}: "parts.${name}"`)]),
  );

  return {
    folder,
    file,
    title: config.title,
    base: toAddress(decode(config.base ?? '/')),
    sources,
    side: config.side ?? {},
    languages,
    moved: config.moved ?? {},
    nav: config.nav ?? [],
    theme,
    parts: { ...parts, ...own },
  };
}
