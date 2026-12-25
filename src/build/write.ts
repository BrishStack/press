import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isInside, realPath } from '../address.js';
import type { Settings } from '../config/index.js';
import { fail } from '../fail.js';

/** Lists the files that press made in the folder. Nothing else in there is ever changed. */
export const MARK = '.bspress';

/** What the output gets, by its path in there: what it holds, or the file to copy. */
export type Files = Map<string, { text: string | Uint8Array } | { copy: string }>;

export interface Output {
  /** Its real path, so that it can be compared with others. */
  folder: string;
  /** What earlier builds say they made. Anyone can write in that list. */
  old: string[];
}

function readMark(file: string): string[] | undefined {
  try {
    if (!lstatSync(file).isFile()) return undefined;
    const { files } = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(files) && files.every((path) => typeof path === 'string') ? files : undefined;
  } catch {
    return undefined;
  }
}

/** Checks that a site can be written to a folder. Changes nothing. */
export function openOutput({ folder, sources }: Settings, out: string): Output {
  const name = relative(folder, out) || '.';
  if (lstatSync(out, { throwIfNoEntry: false }) && !statSync(out, { throwIfNoEntry: false })?.isDirectory())
    fail(`"${name}" is not a folder. Choose one with --out`);
  const real = realPath(out);
  if ([folder, ...sources.map(({ from }) => from)].some((path) => isInside(real, realPath(path))))
    fail(`"${name}" holds the guides or the settings. Choose another folder with --out`);
  const inside = statSync(real, { throwIfNoEntry: false }) ? readdirSync(real) : [];
  if (inside.includes(MARK)) {
    const old = readMark(join(real, MARK));
    return old
      ? { folder: real, old }
      : fail(`"${name}/${MARK}" does not say which files press made. Empty "${name}", or choose another with --out`);
  }
  // `.git` is there when the folder is a branch that gets published.
  if (inside.some((each) => each !== '.git'))
    fail(`"${name}" has files that press did not make. Empty it, or choose another folder with --out`);
  return { folder: real, old: [] };
}

/** Why a path may not be written or deleted, whoever asks for it. */
function whyNot(path: string): string | undefined {
  const parts = path.split(/[\\/]/);
  if (/^\.(?:git|bspress)$/i.test(parts[0]!)) return `"${parts[0]}" is not for pages`;
  // An empty part is that of a path from the root of the disk.
  if (parts.some((part) => /^\.{0,2}$/.test(part) || part.includes('\0')))
    return 'it does not stay in the output folder';
  return undefined;
}

/** What stands at a path, or in place of a folder on the way to it. Links are not followed. */
function find(folder: string, path: string) {
  const parts = path.split('/');
  let at = folder;
  for (const [index, part] of parts.entries()) {
    at = join(at, part);
    const stat = lstatSync(at, { throwIfNoEntry: false });
    if (!stat) return undefined;
    const isLast = index === parts.length - 1;
    // Its name as the disk has it, since some find it under other capitals too.
    if (isLast || !stat.isDirectory()) return { at, isLast, stat, file: stat.isFile() && realpathSync.native(at) };
  }
  return undefined;
}

/** The files of a list that are still there: their real paths, by those in the list. */
function findOld({ folder, old }: Output): Map<string, string> {
  const mine = new Map<string, string>();
  for (const path of old) {
    const found = whyNot(path) ? undefined : find(folder, path);
    if (found?.isLast && found.file) mine.set(path, found.file);
  }
  return mine;
}

/** The files that press made in a folder. Never one outside it, whatever the list there says. */
export function readMade(folder: string): Files {
  try {
    const made = findOld({ folder, old: readMark(join(folder, MARK)) ?? [] });
    return new Map([...made].map(([path, copy]) => [path, { copy }]));
  } catch {
    // A build runs, or a folder cannot be read.
    return new Map();
  }
}

/** Stops when a file has a path that cannot be written, whatever is on the disk. */
export function checkPaths(files: Files): void {
  // Many disks take `P.png` and `p.png` for the same.
  const names = new Map([...files.keys()].map((path) => [path.toLowerCase(), path]));
  for (const path of files.keys()) {
    const reason = whyNot(path);
    if (reason) fail(`"${path}" cannot be written: ${reason}. Nothing was changed`);
    for (let end = path.indexOf('/'); end >= 0; end = path.indexOf('/', end + 1)) {
      const file = names.get(path.slice(0, end).toLowerCase());
      if (file) fail(`"${path}" needs a folder where "${file}" is a file. Rename one of them. Nothing was changed`);
    }
  }
}

/** Stops when a new file has the place of something else. */
function checkNew(folder: string, files: Files, mine: Set<string>): void {
  /** Whether a folder is gone once the old files are. */
  const goes = (path: string): boolean => {
    const inside = readdirSync(path, { withFileTypes: true });
    return (
      inside.length > 0 &&
      inside.every((entry) => {
        const each = join(path, entry.name);
        return entry.isDirectory() ? goes(each) : entry.isFile() && mine.has(realpathSync.native(each));
      })
    );
  };
  for (const path of files.keys()) {
    const found = find(folder, path);
    if (!found || (found.file && mine.has(found.file)) || (found.stat.isDirectory() && goes(found.at))) continue;
    const name = relative(folder, found.at).replaceAll('\\', '/');
    fail(`"${name}" is in the way of "${path}", and press did not make it. Move it away. Nothing was changed`);
  }
}

/** Writes a site, and deletes what earlier builds made and this one does not need. */
export function writeFiles(output: Output, files: Files): void {
  const { folder } = output;
  const mine = new Set(findOld(output).values());
  checkNew(folder, files, mine);

  mkdirSync(folder, { recursive: true });
  const mark = (paths: string[]) =>
    writeFileSync(join(folder, MARK), `${JSON.stringify({ files: [...new Set(paths)].sort() }, null, 1)}\n`);
  // Old and new, so that the next build can clean up after one that was stopped.
  mark([...output.old.filter((path) => !whyNot(path)), ...files.keys()]);
  for (const file of mine) {
    rmSync(file);
    for (let up = dirname(file); up !== folder && !readdirSync(up).length; up = dirname(up)) rmdirSync(up);
  }
  for (const [path, content] of files) {
    const file = join(folder, path);
    mkdirSync(dirname(file), { recursive: true });
    // Never over a file that came in the meantime.
    if ('copy' in content) copyFileSync(content.copy, file, constants.COPYFILE_EXCL);
    else writeFileSync(file, content.text, { flag: 'wx' });
  }
  mark([...files.keys()]);
}
