import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText } from '@brishstack/css';
import { build, type Plugin, type Rollup } from 'vite';
import { isInside, realPath, toPath } from '../address.js';
import type { Files } from '../build/write.js';
import type { Settings, SiteSource } from '../config/index.js';
import { explain, type Problem } from '../fail.js';
import { type Example, findSibling, foldersOf, isAllowed, OUTSIDE, packageOf, packagePlaces } from './examples.js';

/** What the live examples became. */
export interface Bundle {
  files: Files;
  /** The script of each example, by `idOf`: its path in the site. */
  scripts: Map<string, string>;
  /** The script for choosing a device, when an example is in a frame. */
  device: string;
  /** The packages that each of them imports, such as `ui 0.1.0`. */
  packages: Map<string, string[]>;
  /** The other blocks that each of them imports. */
  needs: Map<string, Set<string>>;
  /** The classes in the scripts, and the CSS that they import. */
  classes: Set<string>;
  css: string;
  /** The files beside the guides that are in it. */
  used: string[];
  problems: (Problem & { example?: Example | undefined })[];
}

const FOLDER = 'assets/live';
const ENTRY = 'press-example:';
const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };
/** The compiler writes markup as HTML. A class such as `[&_svg]:size-6` is read as its author wrote it. */
const asWritten = (code: string) => code.replace(/&(amp|lt|gt|quot);/g, (_, name: string) => SIGNS[name]!);

/** In the sources of press it is TypeScript, in the package JavaScript. */
const DRAW = fileURLToPath(new URL(`../browser/example${import.meta.url.slice(-3)}`, import.meta.url));

const DEVICE = DRAW.replace(/example(?=\.\w+$)/, 'device');
const isOwn = (id: string) => [DRAW, DEVICE].some((each) => toPath(each) === toPath(id));

/** The same for an example that is read again. */
export const idOf = ({ page, line, own }: Example) => toPath(own ?? `${page.file}?example=${line}`);
const withoutQuery = (id: string) => id.replace(/\?.*$/s, '');
const isPackage = (file: string) => /[\\/]node_modules[\\/]/.test(file);

/** The true folder of a package that a file can import, the nearest one. */
function findPackage(name: string, from: string): string | undefined {
  for (let at = from; ; at = dirname(at)) {
    const place = join(at, 'node_modules', name);
    if (existsSync(place)) return realPath(place);
    if (at === dirname(at)) return undefined;
  }
}
const nameOf = (source: string) => /^(?:@[^/]+\/)?[^/]+/.exec(source)?.[0] ?? source;

/**
 * Makes a script of each live example, with shared parts. Every problem is told, and what it is about left out. The
 * mistakes in the writing of the examples in `known` are told already.
 */
export async function bundle(settings: Settings, examples: Example[], known: Set<Example>): Promise<Bundle> {
  const { folder, base } = settings;
  const live = examples.filter(({ info }) => info.live);
  const byId = new Map(live.map((example) => [idOf(example), example]));
  const result: Bundle = {
    ...{ files: new Map(), scripts: new Map(), packages: new Map(), needs: new Map() },
    ...{ classes: new Set(), device: '', css: '', used: [] },
    problems: [],
  };
  if (!live.length) return result;
  /** Where packages are looked for, and the one that each place is a part of. */
  const places = packagePlaces(settings).map((place) => ({ place, self: packageOf(join(place, 'x')) }));
  const { transform } = await import('@brishstack/compiler');
  const { default: brishstack } = await import('@brishstack/compiler/vite');

  /** Tells what is wrong in a file: at a line, or at the first line with this word. */
  function problem(id: string, message: string, at: number | string): void {
    const example = byId.get(id);
    const file = example ? (example.own ?? example.page.file) : withoutQuery(id);
    const lines = () => (example?.text ?? readFileSync(file, 'utf8')).split('\n');
    const line =
      typeof at === 'number' ? at : lines().findIndex((each) => each.includes(at)) + 1 || (example?.line ?? 0);
    result.problems.push({ file: relative(folder, file), ...(line && { line }), message, example });
  }

  /** Tells what is wrong with a file, at the first line that seems to use it. */
  function blame(file: string, message: string): void {
    const name = basename(file);
    const id =
      [...byId].find(([, { text }]) => text.includes(name))?.[0] ??
      [...modules, ...styles].find(
        (each) => existsSync(each) && sourceOf(each) && readFileSync(each, 'utf8').includes(name),
      );
    const shown = toPath(relative(folder, file));
    if (id) problem(id, `"${shown}" ${message}`, name);
    else result.problems.push({ file: shown, message });
  }

  /** The source that a file is allowed for. Looked up once, as each import asks for it. */
  const sources = new Map<string, SiteSource | undefined>();
  const allowed = settings.sources.map((source) => ({ source, folders: foldersOf(settings, source) }));
  function sourceOf(id: string): SiteSource | undefined {
    const file = withoutQuery(id);
    if (!sources.has(file) && !byId.has(id)) {
      const found = isPackage(file) ? undefined : allowed.find(({ folders }) => isAllowed(folders, file));
      sources.set(file, found?.source);
    }
    return byId.get(id)?.page.source ?? sources.get(file);
  }

  /** Also those of which nothing is left in a script. */
  const modules = new Set<string>();
  /** The true folders of the packages that were found by their name. Only their files may be from elsewhere. */
  const linked = new Set([packageOf(DRAW)!.at]);
  const isLinked = (file: string) => isPackage(file) || [...linked].some((each) => isInside(each, file));
  /** Examples that cannot be read. */
  const broken = new Set<string>();
  /** Styles that styles import do not come by `resolveId`. */
  const styles = new Set<string>();
  const own: Plugin = {
    name: 'press-live',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (source.startsWith(ENTRY)) return `\0${source}`;
      if (isOwn(source) || byId.has(source)) return source;
      if (!importer) return undefined;
      if (isOwn(importer) && source.startsWith('./')) return DRAW;
      const from = sourceOf(importer);
      if (!from && !isOwn(importer)) {
        // A linked one may use others that are linked.
        if (!isPackage(importer) && /^[\w@]/.test(source)) {
          const place = findPackage(nameOf(source), dirname(withoutQuery(importer)));
          if (place) linked.add(place);
        }
        return undefined;
      }
      const example = byId.get(importer);

      // `#…` is a file that package.json names.
      if (/^(?:\.{0,2}[\\/]|\.\.?$|[a-z]:|file:|#)/i.test(source)) {
        const sibling = example && findSibling(examples, example, source);
        if (sibling) {
          byId.set(idOf(sibling), sibling);
          result.needs.set(importer, (result.needs.get(importer) ?? new Set()).add(idOf(sibling)));
          return idOf(sibling);
        }
        const found = await this.resolve(source, importer, { skipSelf: true });
        // The files that these import would not be seen.
        if (found && /\.(?:s[ac]ss|less|styl(?:us)?)(?:\?|$)/.test(found.id)) {
          problem(importer, `"${source}" is no plain CSS`, source);
          return { id: source, external: true };
        }
        if (found && isAllowed(foldersOf(settings, from!), withoutQuery(found.id))) {
          modules.add(withoutQuery(found.id));
          return found;
        }
        problem(importer, found ? `"${source}" ${OUTSIDE}` : `there is no "${source}"`, source);
        return { id: source, external: true };
      }
      // One copy of each package for all examples: that of the site.
      let why = '';
      for (const { place, self } of places)
        try {
          const found = await this.resolve(source, join(place, 'x'), { skipSelf: true });
          if (!found) continue;
          const name = nameOf(source);
          const folder = findPackage(name, place) ?? (self?.name === name ? self.at : undefined);
          const file = withoutQuery(found.id);
          if (found.id.startsWith('__vite-browser-external')) why = `"${source}" does not work in a browser`;
          // `tea/../../secret.js` is no part of `tea`.
          else if (existsSync(file) && !(folder && isInside(folder, realPath(file))))
            why = `"${source}" is not in the package "${name}"`;
          else {
            if (folder) linked.add(folder);
            // Not what compiled JSX needs.
            const isNamed = example && [`'${source}'`, `"${source}"`].some((each) => example.text.includes(each));
            const about = isNamed && packageOf(withoutQuery(found.id));
            if (about) {
              const text = `${about.name.replace('@brishstack/', '')} ${about.version}`;
              result.packages.set(importer, [...new Set([...(result.packages.get(importer) ?? []), text])].sort());
            }
            return found;
          }
        } catch {
          // The package has no such part.
        }
      problem(
        importer,
        why || `there is no "${source}" to import. Is the package installed beside the settings?`,
        source,
      );
      return { id: source, external: true };
    },
    load(id) {
      if (id.startsWith(`\0${ENTRY}`)) {
        const [target, script] = [idOf(live[Number(id.slice(ENTRY.length + 1))]!), toPath(DRAW)].map((path) =>
          JSON.stringify(path),
        );
        return `import * as example from ${target};\nimport { draw } from ${script};\nexport const start = (box, failed) => draw(example.default, box, failed);`;
      }
      const example = byId.get(id);
      if (!example) return undefined;
      const filename = example.own ?? `${example.page.file}.${example.info.language}`;
      try {
        const { code } = transform(example.text, { filename, stripTypes: true, sourceMap: false });
        return { code, moduleType: 'js' };
      } catch (reason) {
        const { message, loc } = reason as Error & { loc?: { line: number } };
        const [first = ''] = message.split('\n');
        if (!known.has(example))
          problem(id, first.replace(`${filename}: `, '').replace(/ \(\d+:\d+\)$/, ''), loc?.line ?? example.line);
        broken.add(id);
        // Not a module: then nobody is told that an export is missing in it.
        return 'module.exports = {};';
      }
    },
    moduleParsed({ id, exports }) {
      if (!byId.has(id)) modules.add(withoutQuery(id));
      const example = live.find((each) => idOf(each) === id);
      if (example && !broken.has(id) && !exports?.includes('default'))
        for (const each of live)
          if (idOf(each) === id)
            result.problems.push({
              file: relative(folder, each.page.file),
              line: each.line,
              message: 'a live example needs a default export, such as: export default () => <p>Tea</p>;',
              example: each,
            });
    },
  };

  /** Vite bundles each worker by itself. One of an example would need all of the above, so it has none. */
  const noWorker: Plugin = {
    name: 'press-no-worker',
    enforce: 'pre',
    resolveId(source, importer) {
      if (importer || isLinked(source)) return undefined;
      blame(source, 'is a worker, which an example cannot have');
      return '\0press-no-worker';
    },
    load: (id) => (id === '\0press-no-worker' ? '' : undefined),
  };

  let output: Rollup.RollupOutput['output'];
  try {
    const built = await build({
      ...{ root: folder, base, configFile: false, envFile: false, publicDir: false, logLevel: 'silent' },
      // Else it runs the PostCSS settings that it finds.
      css: {
        postcss: {
          plugins: [
            {
              postcssPlugin: 'press-live',
              OnceExit(root) {
                root.walk(({ source }) => {
                  if (source?.input.file) styles.add(source.input.file);
                });
              },
            },
          ],
        },
      },
      // Else those of the shell are in `import.meta.env`.
      envPrefix: 'BSPRESS_HAS_NONE_',
      plugins: [own, brishstack()],
      worker: { plugins: () => [noWorker] },
      build: {
        ...{ write: false, modulePreload: false, target: 'es2022' },
        // A strict Content Security Policy lets no picture stand in a script.
        assetsInlineLimit: 0,
        rolldownOptions: {
          cwd: folder,
          input: {
            ...Object.fromEntries(live.map((_, at) => [`example-${at + 1}`, ENTRY + at])),
            ...(live.some(({ info }) => info.live?.frame) && { device: DEVICE }),
          },
          preserveEntrySignatures: 'strict',
          output: {
            entryFileNames: `${FOLDER}/example-[hash].js`,
            chunkFileNames: `${FOLDER}/part-[hash].js`,
            assetFileNames: `${FOLDER}/[name]-[hash][extname]`,
          },
        },
      },
    });
    ({ output } = [built].flat()[0] as Rollup.RollupOutput);
  } catch (reason) {
    tell(reason);
    return result;
  }

  const pictures = output.flatMap((each) => (each.type === 'asset' ? each.originalFileNames : []));
  for (const file of new Set([...modules, ...styles, ...pictures.map((each) => resolve(folder, each))]))
    if (existsSync(file) && !isPackage(file) && sourceOf(file)) result.used.push(file);
    else if (existsSync(file) && !isLinked(file)) blame(file, OUTSIDE);

  for (const each of output) {
    if (each.type === 'asset') {
      if (each.fileName.endsWith('.css')) result.css += each.source;
      else result.files.set(each.fileName, { text: each.source });
      continue;
    }
    result.files.set(each.fileName, { text: each.code });
    if (each.facadeModuleId?.startsWith(`\0${ENTRY}`))
      result.scripts.set(idOf(live[Number(each.facadeModuleId.slice(ENTRY.length + 1))]!), each.fileName);
    if (each.isEntry && isOwn(each.facadeModuleId ?? '')) result.device = each.fileName;
    for (const { code } of Object.values(each.modules)) if (code) scanText(asWritten(code), result.classes);
  }
  return result;

  /** The errors of the bundler, each at its place as far as that is known. */
  function tell(reason: unknown): void {
    const errors = (reason as { errors?: (Error & { id?: string; loc?: { line: number } })[] }).errors ?? [
      reason as Error,
    ];
    for (const error of errors) {
      const { message, id, loc } = error as Error & { id?: string; loc?: { line: number } };
      const [first = ''] = message.split('\n');
      const [, word = ''] = /"([^"]*)"/.exec(first) ?? [];
      const text = first
        .replace(/^\[[\w:-]+\] /, '')
        .replace(/ \(\d+:\d+\)$/, '')
        .replace(/\?example=(\d+)/g, ':$1');
      const [, file, rest] = /^((?:[a-z]:)?[\\/].*?): (.*)$/i.exec(text) ?? [];
      if (id && (byId.has(id) || sourceOf(id))) problem(id, text, word);
      else if (file && existsSync(file) && loc) problem(file, rest!, loc.line);
      else
        result.problems.push({
          file: settings.file ?? '.',
          message: `the live examples cannot be bundled: ${explain(error, folder)}`,
        });
    }
  }
}
