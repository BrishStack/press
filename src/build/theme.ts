import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, relative, resolve } from 'node:path';
import { asNamed, decode, toPath } from '../address.js';
import type { Problem } from '../fail.js';

/** The user's own theme, in one piece. */
export interface Theme {
  /** The file that the settings name, as seen from them. */
  name: string;
  text: string;
  /** What it needs beside it, such as fonts: the files, by their paths in the site. */
  copies: Map<string, string>;
  /** All that it was read from. */
  files: string[];
  problems: Problem[];
}

/** The two that press brings itself, in case the file is also used in an app. */
const OURS = /@import\s*(["'])@brishstack\/(?:css|ui\/theme\.css)\1\s*;/g;
/** A comment, or a text in quotes, which is kept. */
const COMMENT = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\/\*[\s\S]*?(?:\*\/|$)/g;
const QUOTED = `(?:"([^"]*)"|'([^']*)'|([^\\s;)"']+))`;
/**
 * An `@import` with what it asks for, or a `url()`. Other texts in quotes match without an address, so nothing is found
 * in them.
 */
const ADDRESS = new RegExp(
  `@import\\s*(?:url\\(\\s*)?${QUOTED}\\s*\\)?([^;]*)(?:;|$)|\\burl\\(\\s*${QUOTED}\\s*\\)?|"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'`,
  'gi',
);

/** Reads a theme, with the files it imports in their places. An address from the web stays, for the browser. */
export function readTheme(file: string, folder: string): Theme {
  const copies = new Map<string, string>();
  const files = new Set<string>();
  const problems: Problem[] = [];
  const nameOf = (path: string) => toPath(relative(folder, path));

  const read = (path: string, above: string[]): string => {
    files.add(path);
    const problem = (message: string) => problems.push({ file: nameOf(path), message });
    /** The file at an address, as seen from this one. */
    const find = (address: string): string | undefined => {
      const target = resolve(dirname(path), decode(address));
      // Also when it is not there: `bspress dev` waits for it.
      files.add(target);
      if (!statSync(target, { throwIfNoEntry: false })?.isFile())
        return void problem(`names "${address}", but there is no such file`);
      const real = basename(asNamed(dirname(target), target));
      if (real !== basename(target))
        return void problem(`names "${address}", but the file is "${real}". Capitals matter on most servers`);
      return target;
    };
    const text = readFileSync(path, 'utf8')
      .replace(/^\uFEFF/, '')
      .replace(COMMENT, (_, quoted = ' ') => quoted)
      .replace(OURS, '');
    return text.replace(ADDRESS, (all, ...[a, b, c, when, d, e, f]: (string | undefined)[]) => {
      const imported = a ?? b ?? c;
      if (imported !== undefined) {
        if (/^https:/i.test(imported)) return all;
        const asked = when!.trim();
        const target = /^(?:[a-z][a-z\d+.-]*:|[/#])/i.test(imported)
          ? void problem(`cannot import "${imported}". Name a file, or an address that starts with "https:"`)
          : asked
            ? void problem(`cannot import "${imported}" with "${asked}". Write an "@media" in that file`)
            : find(imported);
        if (!target) return '';
        if (![...above, path].includes(target)) return `${read(target, [...above, path])}\n`;
        problems.push({
          file: nameOf(target),
          message: `imports itself${target === path ? '' : ` by way of ${nameOf(path)}`}`,
        });
        return '';
      }
      const address = d ?? e ?? f;
      if (!address || /^(?:[a-z][a-z\d+.-]*:|[/#])/i.test(address)) return all;
      const [, plain = '', rest = ''] = /^([^?#]*)(.*)$/s.exec(address)!;
      const target = find(plain);
      if (!target) return all;
      const hash = createHash('sha256').update(readFileSync(target)).digest('hex').slice(0, 10);
      const end = extname(target);
      const name = `${basename(target, end).replace(/[^\w.-]+/g, '-')}-${hash}${end}`;
      copies.set(`assets/${name}`, target);
      // The stylesheets of the site are in the same folder.
      return `url("${name}${rest}")`;
    });
  };
  const text = read(file, []);
  return { name: nameOf(file), text, copies, files: [...files], problems };
}
