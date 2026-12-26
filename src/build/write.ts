import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isInside, realPath } from '../address.js';
import type { Settings } from '../config/index.js';
import { explain, fail, OURS } from '../fail.js';

/** Lists the files that press made in the folder. Nothing else in there is ever changed. */
export const MARK = '.bspress';
/** Holds the new files until all of them are written. */
const NEW = '.bspress-new';

/** What the output gets, by its path in there: what it holds, or the file to copy. */
export type Files = Map<string, { text: string | Uint8Array } | { copy: string }>;

export interface Output {
  /** Its real path, so that it can be compared with others. */
  folder: string;
  /** The folder of the settings, from which people see it. */
  from: string;
  /** What earlier builds say they made. Anyone can write in that list. */
  old: Made;
}

/** The files that press made, each with the hashes of what it wrote there, or an empty text when that is not known. */
type Made = Map<string, string>;

const hashOf = (content: string | Uint8Array) => createHash('sha1').update(content).digest('hex');

function readMark(file: string): Made | undefined {
  try {
    if (!lstatSync(file).isFile()) return undefined;
    const { files } = JSON.parse(readFileSync(file, 'utf8'));
    // An older press wrote only the names.
    const made: [unknown, unknown][] = Array.isArray(files) ? files.map((path) => [path, '']) : Object.entries(files);
    return made.every((each) => each.every((text) => typeof text === 'string'))
      ? new Map(made as [string, string][])
      : undefined;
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
      ? { folder: real, from: folder, old }
      : fail(`"${name}/${MARK}" does not say which files press made. Empty "${name}", or choose another with --out`);
  }
  // `.git` is there when the folder is a branch that gets published.
  if (inside.some((each) => each !== '.git' && each !== NEW))
    fail(`"${name}" has files that press did not make. Empty it, or choose another folder with --out`);
  return { folder: real, from: folder, old: new Map() };
}

/** Why a path may not be written or deleted, whoever asks for it. */
function whyNot(path: string): string | undefined {
  const parts = path.split(/[\\/]/);
  if (/^\.(?:git|bspress(?:-new)?)$/i.test(parts[0]!)) return `"${parts[0]}" is not for pages`;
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
function findOld({ folder, old }: Pick<Output, 'folder' | 'old'>): Map<string, string> {
  const mine = new Map<string, string>();
  for (const path of old.keys()) {
    const found = whyNot(path) ? undefined : find(folder, path);
    if (found?.isLast && found.file) mine.set(path, found.file);
  }
  return mine;
}

/** The files that press made in a folder. Never one outside it, whatever the list there says. */
export function readMade(folder: string): Files {
  try {
    const made = findOld({ folder, old: readMark(join(folder, MARK)) ?? new Map() });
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

/** Stops when a file in the list is no longer what press wrote. */
function checkOld({ folder, from, old }: Output, found: Map<string, string>): void {
  // Two names in the list may be one file, on a disk where capitals make no difference.
  const hashes = new Map<string, string[]>();
  for (const [path, file] of found) hashes.set(file, [...(hashes.get(file) ?? []), old.get(path)!]);
  const changed = [...hashes]
    .filter(([file, known]) => !known.includes('') && !known.join().includes(hashOf(readFileSync(file))))
    .map(([file]) => relative(from, file).replaceAll('\\', '/'))
    .sort();
  if (!changed.length) return;
  const isOne = changed.length === 1;
  const what = isOne ? 'is not as press wrote it' : `and ${changed.length - 1} more are not as press wrote them`;
  const [one, out] = [isOne ? 'it' : 'them', relative(from, folder)];
  fail(`"${changed[0]}" ${what}. Move ${one} out of "${out}" to keep ${one}, or delete ${one}. Nothing was changed`);
}

/** Writes a site, and deletes what earlier builds made and this one does not need. */
export function writeFiles(output: Output, files: Files): void {
  const { folder, from, old } = output;
  const waiting = join(folder, NEW);
  let isWhole = true;
  try {
    rmSync(waiting, { recursive: true, force: true });
    mkdirSync(waiting, { recursive: true });
    // All that can fill the disk comes first, beside the site: from then on files only get other names.
    const ready = (name: string, content: string | Uint8Array) => {
      writeFileSync(join(waiting, name), content);
      return hashOf(content);
    };
    const made: Made = new Map();
    for (const [path, content] of files)
      made.set(path, ready(`${made.size}`, 'copy' in content ? readFileSync(content.copy) : content.text));
    const list = (all: Made) => `${JSON.stringify({ files: Object.fromEntries([...all].sort()) }, null, 1)}\n`;
    // Old and new, so that the next build can clean up after one that was stopped.
    const both: Made = new Map([...old].filter(([path]) => !whyNot(path)));
    for (const [path, hash] of made) both.set(path, both.get(path) === '' ? '' : `${both.get(path) ?? ''} ${hash}`);
    ready('both', list(both));
    ready('made', list(made));

    const found = findOld(output);
    checkOld(output, found);
    const mine = new Set(found.values());
    checkNew(folder, files, mine);

    const mark = (name: string) => renameSync(join(waiting, name), join(folder, MARK));
    mark('both');
    const places = [...files.keys()].map((path) => join(folder, path));
    const stays = new Set(places);
    for (const file of mine) {
      if (stays.has(file)) continue;
      rmSync(file);
      isWhole = false;
      for (let up = dirname(file); up !== folder && !readdirSync(up).length; up = dirname(up)) rmdirSync(up);
    }
    for (const [at, place] of places.entries()) {
      mkdirSync(dirname(place), { recursive: true });
      renameSync(join(waiting, `${at}`), place);
      isWhole = false;
    }
    mark('made');
  } catch (reason) {
    if (!(reason as NodeJS.ErrnoException).code) throw reason;
    const why = explain(reason, from).replace(OURS, '');
    const state = isWhole ? 'Nothing in it was changed' : 'The site in it is not whole: solve this, and build again';
    fail(`"${relative(from, folder)}" could not be written: ${why}. ${state}`, reason);
  } finally {
    rmSync(waiting, { recursive: true, force: true });
  }
}
