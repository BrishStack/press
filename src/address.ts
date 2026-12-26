import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';

/** Undoes `%20` and the like. A `%` that means nothing stays. */
export function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The address of a path: `/a b` → `/a%20b/`. The two ways to type a letter such as ড় give one address. */
export function toAddress(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return ['', ...parts.map((part) => encodeURIComponent(part.normalize('NFC'))), ''].join('/');
}

/** A path of the disk as the web writes it. */
export const toPath = (path: string): string => path.replaceAll('\\', '/');

/** Whether a file is in a folder, or is the folder itself. */
export function isInside(folder: string, file: string): boolean {
  const path = relative(folder, file);
  return !/^\.\.(?:[\\/]|$)/.test(path) && !isAbsolute(path);
}

/** The one true path of a file: no links on the way, and capitals as the disk has them. It may not be there yet. */
export function realPath(path: string): string {
  return existsSync(path) ? realpathSync.native(path) : join(realPath(dirname(path)), basename(path));
}

/**
 * The path of a file with the capitals that it has on the disk, as seen from a folder. Some disks find it with others
 * too, but most servers do not. The two ways to type a letter such as ড় are the same here.
 */
export function asNamed(folder: string, file: string): string {
  const key = (name: string) => name.normalize('NFC');
  let at = folder;
  for (const part of toPath(relative(folder, file)).split('/')) {
    const names = readdirSync(at);
    const isThere = names.some((name) => key(name) === key(part));
    const other = names.find((name) => key(name).toLowerCase() === key(part).toLowerCase());
    at = join(at, isThere ? part : (other ?? part));
  }
  return at;
}
