import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, parse, relative, resolve } from 'node:path';
import type { Settings } from '../config/index.js';
import { isInside, toPath } from '../address.js';
import { fail, type Problem } from '../fail.js';
import {
  changeImports,
  type Example,
  findImports,
  findSibling,
  foldersOf,
  isAllowed,
  isGuess,
  namesFile,
  OUTSIDE,
  packageOf,
  packagePlaces,
} from '../live/examples.js';

export interface TypeScript {
  version: string;
  /** Its command, which is the same in 5 and 7. What a program can call is not. */
  command: string;
}

/** The TypeScript of the project. */
export function findTypeScript(places: string[]): TypeScript {
  for (const place of places)
    try {
      const file = createRequire(join(place, 'x')).resolve('typescript/package.json');
      const { version, bin } = JSON.parse(readFileSync(file, 'utf8'));
      return { version, command: join(dirname(file), bin.tsc) };
    } catch {
      // Not there: the next one.
    }
  return fail(
    'the examples are checked with TypeScript, which is not installed. Add it with: npm install --save-dev typescript',
  );
}

const run = (command: string, cwd: string) =>
  new Promise<{ failed: boolean; text: string }>((done) => {
    const options = { cwd, encoding: 'utf8', maxBuffer: 2 ** 28 } as const;
    execFile(process.execPath, [command, '-p', '.', '--pretty', 'false'], options, (error, out, err) =>
      done({ failed: error !== null, text: (out + err).trim() }),
    );
  });

/** Every `node_modules` that a file in one of these folders can see, the nearest first. */
function packageFolders(places: string[]): string[] {
  const found = new Set<string>();
  for (const place of places)
    for (let at = place; ; at = dirname(at)) {
      const folder = join(at, 'node_modules');
      if (existsSync(folder)) found.add(folder);
      if (at === dirname(at)) break;
    }
  return [...found];
}

/** What went wrong in an example, or in a file of its own. */
export interface TypeProblem extends Problem {
  line: number;
  example?: Example | undefined;
}

/** A file that TypeScript looks at. */
interface Checked {
  /** Where it comes from. */
  file: string;
  text: string;
  example?: Example;
}

const isJavaScript = (path: string) => /\.jsx?$/.test(path);
/** Whether an error is about the writing: then TypeScript looks at the types of no file. */
const isSyntax = (code: string) => /^(?:(?:1|8|17)\d{3}|2657)$/.test(code);

function readErrors(text: string, folder: string) {
  const found: { path: string; line: number; code: string; message: string }[] = [];
  // Lines that start with a space say more about the one before.
  for (const each of text.split(/\r?\n(?!\s)/)) {
    const [, path, line, code, message] = /^(.+)\((\d+),\d+\): error TS(\d+): ([\s\S]*)$/.exec(each) ?? [];
    if (path)
      found.push({
        path: resolve(folder, path),
        line: Number(line),
        code: code!,
        message: message!.replace(/\r?\n/g, '\n    '),
      });
  }
  return found;
}

/** Guides show several ways to write an element below each other. A `;` between them makes that a program. */
async function part(text: string, filename: string): Promise<string> {
  const { transform } = await import('@brishstack/compiler');
  for (let result = text; ; )
    try {
      transform(result, { filename, sourceMap: false });
      return result;
    } catch (reason) {
      const { reasonCode, pos } = reason as { reasonCode?: string; pos: number };
      if (reasonCode !== 'UnwrappedAdjacentJSXElements') return result;
      result = `${result.slice(0, pos)};${result.slice(pos)}`;
    }
}

/** All that TypeScript could take for this path: for `./a.js` also `a.ts`. */
const filesOf = (path: string) =>
  ['', '.ts', '.tsx', '.js', '.jsx', '.d.ts'].flatMap((end) => [path + end, path.replace(/\.[jt]sx?$/, '') + end]);

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** What an example imports in place of a block that cannot be read. */
const UNREADABLE = 'bspress-unreadable';

const OPTIONS = {
  ...{ noEmit: true, skipLibCheck: true, allowJs: true, checkJs: true, resolveJsonModule: true },
  ...{ target: 'esnext', module: 'esnext', moduleResolution: 'bundler', allowImportingTsExtensions: true },
  ...{ jsx: 'preserve', jsxImportSource: '@brishstack/js' },
};

/** Runs TypeScript on some files of a folder that has `all`, and tells what it finds. */
async function lookAt(
  files: Map<string, Checked>,
  all: Map<string, Checked>,
  { version, command }: TypeScript,
  folder: string,
  compilerOptions: object,
  tell: (about: Checked, line: number, message: string) => void,
): Promise<void> {
  // It tells nothing else while one file cannot be read. So those are told, and left out the next time.
  for (let isDone = false; !isDone; ) {
    const config = { compilerOptions, files: ['elements.ts', 'unreadable.d.ts', ...files.keys()] };
    writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify(config));
    const { failed, text } = await run(command, folder);
    const found = readErrors(text, folder);
    if (failed && !found.length) fail(`TypeScript ${version} says: ${text}`);

    const unread = new Set(found.filter(({ code }) => isSyntax(code)).map(({ path }) => path));
    // What is given to a name that is not there has no type either. That is no second mistake.
    const unknown = new Set(found.filter(({ code }) => /^(?:2304|2307|2552)$/.test(code)).map(({ path }) => path));
    for (const { path, line, code, message } of found) {
      const about = files.get(path);
      // Told already, or by the other run, or not to be told: this one only imports it.
      if (!about && all.has(path)) continue;
      if (isJavaScript(path)) {
        // It cannot give types. So an empty list is one of `never`, and so is what cannot be known, as in `Each<never>`.
        const isNever = /\bnever\b/.test(message) && /\[\s*\]/.test(about?.text ?? '');
        if (/^7\d{3}$/.test(code) || isNever || /(?:<|: )never\b/.test(message)) continue;
      } else if (/^7\d{3}$/.test(code) && unknown.has(path)) continue;
      tell(about ?? { file: path, text: '' }, line, message);
    }

    // Without the names that a folder declares, there would be a mistake at each use.
    isDone = ![...unread].some((path) => files.get(path)?.example);
    for (const path of unread) files.delete(path);
  }
}

/**
 * Lets TypeScript look at the examples. They are written to a folder of their own, each on the lines it has in its
 * guide: so a line that TypeScript names is that of the guide.
 */
export async function checkTypes(
  settings: Settings,
  examples: Example[],
  typescript: TypeScript,
): Promise<TypeProblem[]> {
  const places = packagePlaces(settings);
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'bspress-check-')));
  const problems: TypeProblem[] = [];
  const clear = () => rmSync(temp, { recursive: true, force: true });
  /** Ctrl+C ends the program at once. */
  const stop = (signal: NodeJS.Signals) => {
    clear();
    unlisten();
    process.kill(process.pid, signal);
  };
  const unlisten = () => {
    for (const signal of SIGNALS) process.off(signal, stop);
  };
  for (const signal of SIGNALS) process.once(signal, stop);
  try {
    // One in the other, as Node and TypeScript look for a package in the nearest folder first.
    let inner = temp;
    for (const folder of packageFolders(places).reverse()) {
      symlinkSync(folder, join(inner, 'node_modules'), 'junction');
      inner = join(inner, 'in');
      mkdirSync(inner);
    }
    // Guides of a package use its own name, which Node and Vite know in its folder.
    const own = packageOf(join(settings.folder, 'x'));
    if (own) {
      const link = join(inner, 'node_modules', own.name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(own.at, link, 'junction');
    }
    const hasNode = packageFolders(places).some((folder) => existsSync(join(folder, '@types/node')));
    // The first knows styles, pictures and `import.meta.env`, which the bundler takes.
    const types = ['vite/client', ...(hasNode ? ['node'] : [])];

    for (const [index, source] of settings.sources.entries()) {
      const some = examples.filter(({ page }) => page.source === source);
      if (!some.some(({ info }) => info.check)) continue;
      const folder = join(inner, String(index));
      /** The place of a file in there: as if that folder were the disk. */
      const mirror = (file: string) => join(folder, relative(parse(file).root, file));
      const pathOf = ({ page, line, info, own }: Example) => mirror(own ?? `${page.file}-${line}.${info.language}`);
      const files = new Map<string, Checked>();
      const tell = ({ file, example }: Checked, line: number, message: string) =>
        problems.push({
          ...{ file: relative(settings.folder, file), example },
          // One about the end is not below it.
          line: example ? Math.min(line, example.text.trimEnd().split('\n').length) : line,
          // What stands in there is named as on the disk.
          message: message
            .replaceAll(`${toPath(folder)}/`, toPath(parse(source.from).root))
            .replace(/\.md-(\d+)(?:\.[jt]sx?)?\b/g, '.md:$1'),
        });
      const languageOf = ({ info, own }: Example) => (own ? extname(own).slice(1) : info.language);
      /** The examples that can be read. What is imported from another one has any type. */
      const texts = new Map<Example, string>();
      for (const each of some) {
        const canRead = (text: string) => findImports(text, languageOf(each)) !== undefined;
        // Live ones must be right as they stand.
        const text = canRead(each.text) || each.info.live ? each.text : await part(each.text, pathOf(each));
        if (canRead(text)) texts.set(each, text);
      }

      const names = namesFile(source);
      const namesText = existsSync(names) ? readFileSync(names, 'utf8') : '';
      const declared = (findImports(namesText, 'ts') ?? [])
        .map(({ path }) => path)
        .filter((path) => path.includes('*'));
      const folders = foldersOf(settings, source);

      function add(path: string, about: Checked): void {
        const { file, example } = about;
        let isOutside = false;
        const language = example ? languageOf(example) : 'ts';
        about.text = changeImports(about.text, language, (to, line) => {
          const sibling = example && findSibling(some, example, to);
          if (sibling && !texts.has(sibling)) return UNREADABLE;
          if (sibling) return `./${toPath(relative(dirname(path), pathOf(sibling)))}`;
          // As Vite has it, one that starts with `/` is in the folder of the settings.
          const isRoot = to.startsWith('/') && !folders.some((each) => isInside(each, to));
          const target = isRoot ? join(settings.folder, to) : resolve(dirname(file), to);
          const taken = filesOf(target);
          if (taken.every((each) => isAllowed(folders, each))) {
            if (example?.info.check && isGuess(declared, to) && !taken.some((each) => existsSync(each)))
              tell(about, line, `there is no file "${to}"`);
            return isRoot ? toPath(target) : to;
          }
          if (example?.info.check === false) return UNREADABLE;
          tell(about, line, `"${to}" ${OUTSIDE}`);
          isOutside = true;
          return to;
        });
        if (isOutside) return;
        mkdirSync(dirname(path), { recursive: true });
        files.set(path, about);
      }
      if (namesText) add(mirror(names), { file: names, text: namesText });
      // Without an import or an export, the names of one would be seen by the others.
      // A file that is checked too comes in place of one that is not.
      for (const isChecked of [false, true])
        for (const example of some)
          if (example.info.check === isChecked && (isChecked || texts.has(example)))
            add(pathOf(example), {
              file: example.own ?? example.page.file,
              text: `${texts.get(example) ?? example.text}\nexport {};\n`,
              example,
            });

      mkdirSync(folder, { recursive: true });
      // The types of the elements in JSX.
      writeFileSync(join(folder, 'elements.ts'), `import type {} from '@brishstack/web';`);
      writeFileSync(join(folder, 'unreadable.d.ts'), `declare module '${UNREADABLE}';`);
      // What an example imports beside its guide is on the real disk.
      const rootDirs = [folder, parse(source.from).root];
      const all = [...files];
      for (const [path, { text }] of all) writeFileSync(path, text);
      const looked = all.filter(([, { example }]) => example?.info.check !== false);
      const typed = new Map(looked.filter(([path]) => !isJavaScript(path)));
      const untyped = new Map(looked.filter(([path]) => isJavaScript(path) || path === mirror(names)));
      // JavaScript cannot give the types that `strict` asks for.
      for (const [part, strict] of [
        [typed, true],
        [untyped, false],
      ] as const)
        if ([...part.values()].some(({ example }) => example))
          await lookAt(part, files, typescript, folder, { ...OPTIONS, strict, types, rootDirs }, tell);
    }
  } finally {
    clear();
    unlisten();
  }
  return problems;
}
