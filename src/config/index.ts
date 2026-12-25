import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadConfigFromFile } from 'vite';
import { decode, toAddress } from '../address.js';
import { fail } from '../fail.js';
import { checkConfig } from './check.js';
import type { SideGroup } from './define.js';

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
  languages: { code: string; from: string | undefined }[];
  moved: Record<string, string>;
}
export interface SiteSource {
  from: string;
  at: string;
  edit: string | undefined;
}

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
  const languages = Object.entries(config.languages ?? { en: { name: 'English' } }).map(([code, { from }]) => ({
    code,
    from,
  }));
  for (const { code, from } of languages)
    if (from && !sources.some((source) => hasFolder(source.from, from.split('/'))))
      fail(`${file}: "languages.${code}.from": there is no folder "${from}" in any source`);

  return {
    folder,
    file,
    title: config.title,
    base: toAddress(decode(config.base ?? '/')),
    sources,
    side: config.side ?? {},
    languages,
    moved: config.moved ?? {},
  };
}
