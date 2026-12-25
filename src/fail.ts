import { dirname, relative } from 'node:path';

/** Something in a guide or the settings that must be put right. */
export interface Problem {
  /** As seen from the folder of the settings. */
  file: string;
  line?: number;
  message: string;
}

/** What every message starts with. */
export const OURS = '@brishstack/press: ';

export function fail(message: string, cause?: unknown): never {
  throw new Error(OURS + message, { cause });
}

/** The message of an error. One of the disk names the file as seen from the folder, and says plainly what it is. */
export function explain(reason: unknown, folder: string): string {
  if (!(reason instanceof Error)) return String(reason);
  const { path, syscall } = reason as NodeJS.ErrnoException;
  const [, why] = /^[A-Z\d]+: ([^,]+)/.exec(reason.message) ?? [];
  return path && syscall && why ? `${OURS}"${relative(folder, path) || '.'}" cannot be used: ${why}` : reason.message;
}

/** A text of another program, with its paths as seen from the folder: none tells where that is on this computer. */
export function withoutPaths(text: string, folder: string): string {
  let result = text;
  for (let [at, up] = [folder, '']; at !== dirname(at); [at, up] = [dirname(at), `${up}../`]) {
    // `/app/` alone tells nothing, and may be an address.
    if (up && dirname(at) === dirname(dirname(at))) break;
    for (const path of new Set([at, at.replaceAll('\\', '/')]))
      result = result.replace(new RegExp(`(?<![\\w./-])${path.replace(/\W/g, '\\$&')}[\\\\/]`, 'g'), up);
  }
  return result;
}
