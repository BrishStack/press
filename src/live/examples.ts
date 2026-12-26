import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
import { decode, isInside, realPath, toPath } from '../address.js';
import type { Settings, SiteSource } from '../config/index.js';
import { fail, type Problem } from '../fail.js';
import { type CodeInfo, isScript } from '../markdown/index.js';
import type { Page } from '../pages/find.js';

/** A code block that can be checked, or run. */
export interface Example {
  page: Page;
  line: number;
  info: CodeInfo;
  /** The module, on the same lines as in its file. */
  text: string;
  /** Its own file, when it is a part of one. */
  own: string | undefined;
}

function readPackage(about: string, file: string): { name?: string; version: string } {
  try {
    return JSON.parse(readFileSync(about, 'utf8')) ?? {};
  } catch (reason) {
    return fail(`"${toPath(relative(dirname(file), about))}" is not valid JSON: ${(reason as Error).message}`, reason);
  }
}

/** The package that a file is in: its folder, name and version. */
export function packageOf(file: string): { at: string; name: string; version: string } | undefined {
  for (let at = dirname(file); at !== dirname(at); at = dirname(at)) {
    const about = join(at, 'package.json');
    if (!existsSync(about)) continue;
    const { name, version } = readPackage(about, file);
    // Some have more of them inside, without a name.
    if (name) return { at, name, version };
  }
  return undefined;
}

/** Where the packages of the examples are looked for: beside the settings, then beside press. */
export const packagePlaces = ({ folder }: Settings): string[] => [
  folder,
  fileURLToPath(new URL('..', import.meta.url)),
];

/** The folders that the examples of a source may use files of: its own, and that of the site. */
export const foldersOf = ({ folder }: Settings, source: SiteSource): string[] => [source.from, folder].map(realPath);
export function isAllowed(folders: string[], file: string): boolean {
  const real = realPath(file);
  return folders.some((each) => isInside(each, real));
}
export const OUTSIDE = 'is outside the folder of the guides and that of the site';

/**
 * The block of the same guide that is named after the script an example imports: `./cup.js` for `cup.ts`. The path is
 * seen from the name of the example. Without one its place is not known, so the end of the path is enough when only one
 * block has it. An example with a file of its own imports what is beside that.
 */
export function findSibling(examples: Example[], example: Example, source: string): Example | undefined {
  if (example.own || !/^\.\.?\//.test(source)) return undefined;
  const { page, info } = example;
  const nameOf = (path: string) => posix.normalize(path).replace(/\.[jt]sx?$/, '');
  const name = nameOf(posix.join(posix.dirname(info.file ?? ''), source));
  const others = examples.filter((each) => each !== example && each.page === page && each.info.file);
  const ends = info.file ? [] : others.filter((each) => nameOf(each.info.file!).endsWith(`/${name}`));
  return others.find((each) => nameOf(each.info.file!) === name) ?? (ends.length === 1 ? ends[0] : undefined);
}

/** The examples of all guides. One that is a part of a file must stand in there as it is. */
export function findExamples(settings: Settings, pages: Page[]): { examples: Example[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const examples: Example[] = [];
  for (const page of pages)
    for (const { line, code, info } of page.blocks) {
      const problem = (message: string) => problems.push({ file: relative(settings.folder, page.file), line, message });
      // Those to be taken out are not in it, but the others keep their numbers.
      const kept = (line: string, at: number) => (info.marks.get(at + 1) === 'del' ? undefined : line);
      const lines = code.split('\n').map(kept);
      let text = '\n'.repeat(line) + lines.join('\n');
      let own: string | undefined;
      if (info.from) {
        own = resolve(dirname(page.file), decode(info.from));
        if (!isAllowed(foldersOf(settings, page.source), own)) {
          problem(`"${info.from}" ${OUTSIDE}`);
          continue;
        }
        if (!statSync(own, { throwIfNoEntry: false })?.isFile()) {
          problem(`there is no file "${info.from}"`);
          continue;
        }
        text = readFileSync(own, 'utf8')
          .replace(/^\uFEFF/, '')
          .replace(/\r\n?/g, '\n');
        // Whole lines, and at least one. A block that shows no code may leave them to the file.
        const part = lines.filter((each) => each !== undefined).join('\n');
        if (!(info.live?.only && !part.trim()) && (!part.trim() || !`\n${text}\n`.includes(`\n${part}`))) {
          problem(`this is not as it stands in ${relative(settings.folder, own)}`);
          continue;
        }
      }
      if (isScript(own ? extname(own).slice(1) : info.language)) examples.push({ page, line, info, text, own });
      else if (info.live) problem(`"live" works with tsx, ts, jsx and js, and "${info.from}" is none of them`);
    }
  return { examples, problems };
}

interface Import {
  path: string;
  at: number;
  /** Whether it is a path, and not the name of a package. */
  isFile: boolean;
}
const PATH = /^(?:\.{0,2}\/|\.\.?$)/;
/** `from '…'` and `import('…')` with a path, for a text that cannot be parsed. */
const PATHS = /\b(?:from\s*|import\s*\(?\s*)(["'])(\.{0,2}\/[^"'\n]+|\.\.?)\1/g;
const REFERENCE = /^\/\s*<reference\s+path\s*=\s*(["'])(.+?)\1/;

/** The parts of a program that name another file, by the property that does. */
const NAMES: Record<string, string> = {
  ...{ ImportDeclaration: 'source', ExportNamedDeclaration: 'source', ExportAllDeclaration: 'source' },
  ...{ ImportExpression: 'source', TSImportType: 'source' },
  ...{ TSExternalModuleReference: 'expression', TSModuleDeclaration: 'id' },
};

/** What a script imports, with its place. Nothing when the script cannot be parsed. */
export function findImports(text: string, language: string): Import[] | undefined {
  // JSX is fine in a `.js` too.
  const { program, comments, errors } = parseSync(`x.${language === 'js' ? 'jsx' : language}`, text);
  if (errors.length) return undefined;
  const found: Import[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const { type } = node as { type?: string };
    const name = type && (node as Record<string, { value?: unknown; start: number } | null>)[NAMES[type] ?? ''];
    if (name && typeof name.value === 'string')
      found.push({ path: name.value, at: name.start + 1, isFile: PATH.test(name.value) });
    for (const each of Object.values(node)) walk(each);
  };
  walk(program);
  for (const { value, start } of comments) {
    const [all, , path] = REFERENCE.exec(value) ?? [];
    if (path) found.push({ path, at: start + 1 + all!.length - path.length, isFile: true });
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Puts other paths in the imports of a text. Names of packages stay. */
export function changeImports(text: string, language: string, change: (path: string, line: number) => string): string {
  const found =
    findImports(text, language) ??
    [...text.matchAll(PATHS)].map(({ 0: all, 2: path = '', index }) => ({
      ...{ path, at: index + all.length - 1 - path.length, isFile: true },
    }));
  let result = '';
  let end = 0;
  for (const { path, at, isFile } of found) {
    // With a sign in it that is written in another way, it is not where it seems.
    if (!isFile || !text.startsWith(path, at)) continue;
    result += text.slice(end, at) + change(path, text.slice(0, at).split('\n').length);
    end = at + path.length;
  }
  return result + text.slice(end);
}

/** The names that the examples of a source may use without declaring them. */
export const namesFile = (source: SiteSource): string => join(source.from, 'examples.ts');

/**
 * Whether such a file declares a module with a `*` that only seems to be the one at `path`. TypeScript takes
 * `'*\/tea.js'` for a `tea.js` in any folder, but it is the one beside the guide, or above it.
 */
export function isGuess(declared: string[], path: string): boolean {
  const stars = declared.flatMap((name) => {
    const [start = '', end = ''] = name.split('*');
    const fits = path.length >= start.length + end.length && path.startsWith(start) && path.endsWith(end);
    return fits ? path.slice(start.length, path.length - end.length) : [];
  });
  return stars.length > 0 && !stars.some((star) => /^[./]*$/.test(star));
}
