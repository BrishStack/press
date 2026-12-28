import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { decode, realPath, toAddress } from '../address.js';
import { MARK } from '../build/write.js';
import type { SideGroup } from '../config/define.js';
import type { Settings, SiteSource } from '../config/index.js';
import type { Problem } from '../fail.js';
import { type Block, type Heading, read, type Section, type Told } from '../markdown/index.js';

export interface Page {
  /** The address in the site, without its base: `/ui/select/`. */
  path: string;
  /** The guide on the disk. */
  file: string;
  title: string;
  /** Empty when the guide has no paragraph. */
  description: string;
  headings: Heading[];
  sections: Section[];
  blocks: Block[];
  /** What only `bspress check` tells. */
  advice: Told[];
  /** The code of its language. */
  language: string;
  /** Its guide in the first language, which it shows while nobody has translated that. */
  original?: Page;
  /** What stands in the file. */
  text: string;
  source: SiteSource;
  /** The address without the language: the same page in another one has the same. */
  own: string;
  /** Whether it is drawn as the first page of a site. */
  home: boolean;
  /** The group that the settings put it in. */
  group: SideGroup | undefined;
  /** The folder it is in, just below its source. */
  folder: string | undefined;
}

/** A guide that `without` keeps from the site. */
export type LeftOut = Pick<Page, 'file' | 'source'>;

/** The page of its folder. */
export const isIndex = (file: string) => /^(?:index|readme)\.md$/i.test(basename(file));

/** Every guide in a folder. Hidden files, installed packages, links to other places and what was built are left out. */
function* guides(folder: string, out: string | undefined): Generator<string> {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (realPath(path) !== out && !existsSync(join(path, MARK))) yield* guides(path, out);
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) yield path;
  }
}

/** A file as seen from its source, with `/`, without the folder of its language; and that language. */
export function place({ languages }: Settings, source: SiteSource, file: string) {
  const path = relative(source.from, file).replaceAll('\\', '/');
  // Also for the folder itself.
  const language = languages.find(({ from }) => from && `${path}/`.startsWith(`${from}/`));
  const rest = language ? path.slice(language.from!.length + 1) : path;
  return {
    language: language?.code ?? languages[0]!.code,
    rest,
    /** Where it stands in the site. The language comes first, as in `/bn/ui/select/`. */
    address: (name: string) => toAddress(`${language?.code ?? ''}/${source.at}/${name}`),
  };
}

/** `first-steps` → `First steps` */
export function fromName(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words && words[0]!.toUpperCase() + words.slice(1);
}

const { compare } = new Intl.Collator('en', { numeric: true });
/** Folder by folder, `2-a` before `10-b`, and the page of a folder before those in it. */
function byName(a: string[], b: string[]): number {
  for (const [at, part] of a.entries()) {
    if (b[at] === undefined) return 1;
    const order = compare(part, b[at]) || (part < b[at] ? -1 : part > b[at] ? 1 : 0);
    if (order) return order;
  }
  return a.length - b.length;
}

/** The address of a guide that the settings name: `index` is the page of its folder. */
const addressOf = (at: string, name: string) => toAddress(`${at}/${name.replace(/(^|\/)index$/, '$1')}`);

/** Whether a name in `without` is that of the guide at `own`, or of a folder that it is in. */
function isNamed(name: string, { at }: SiteSource, own: string): boolean {
  const path = addressOf(at, name);
  if (own === path) return /[^/]/.test(name);
  return path !== toAddress(at) && !/(?:^|\/)index$/.test(name) && own.startsWith(path);
}

/** The addresses that the settings put in order, with their place in it. */
function sideOrder({ side }: Settings) {
  const order = new Map<string, { rank: number; key: string; name: string; group: SideGroup }>();
  for (const [key, groups] of Object.entries(side))
    for (const group of groups)
      for (const name of group.pages) {
        const path = addressOf(decode(key), name);
        if (!order.has(path)) order.set(path, { rank: order.size, key, name, group });
      }
  return order;
}

/**
 * All guides as pages: by language, then by the address of its source, then as the settings say, then by name. A language with guides also
 * has a page for each guide of the first language that it does not translate. `out` is not read, and neither is a guide
 * that the settings leave out.
 */
export function findPages(
  settings: Settings,
  out?: string,
): { pages: Page[]; problems: Problem[]; leftOut: LeftOut[] } {
  const { folder, sources, languages, title } = settings;
  const side = sideOrder(settings);
  const named = new Set<string>();
  const problems: Problem[] = [];
  const leftOut: LeftOut[] = [];

  const found = sources.flatMap((source, sourceAt) => {
    // Those at one address share a list.
    const listAt = sources.findIndex(({ at }) => toAddress(at) === toAddress(source.at));
    const unused = new Set(source.without);
    const inSource = [...guides(source.from, out)].flatMap((file) => {
      const { language, rest, address } = place(settings, source, file);
      const name = isIndex(file) ? rest.slice(0, -basename(file).length) : rest.slice(0, -3);
      // The same page in every language has the same place.
      const own = toAddress(`${source.at}/${name}`);
      const names = source.without.filter((each) => isNamed(each, source, own));
      for (const each of names) unused.delete(each);
      if (names.length) {
        leftOut.push({ file, source });
        return [];
      }
      const rank = side.get(own)?.rank ?? Number.POSITIVE_INFINITY;
      named.add(own);
      const path = address(name);
      const text = readFileSync(file, 'utf8');
      const about = read(text, settings.markdown);
      const last = decode(own.split('/').at(-2)!);
      const parts = name.split('/').filter(Boolean);
      const page: Page = {
        path,
        file,
        title: about.title ?? (own === '/' ? (title ?? 'Home') : fromName(last)),
        description: about.description,
        headings: about.headings,
        sections: about.sections,
        blocks: about.blocks,
        advice: about.advice,
        language,
        text,
        source,
        own,
        home: about.home,
        group: side.get(own)?.group,
        folder: parts.length > 1 || isIndex(file) ? parts[0] : undefined,
      };
      return { page, order: [languages.findIndex(({ code }) => code === language), listAt, rank] as const, parts };
    });
    for (const name of unused)
      problems.push({
        file: settings.file!,
        message: `"sources[${sourceAt}].without" names "${name}", but there is no such guide or folder`,
      });
    return inSource;
  });
  const [main, ...others] = languages.map(({ code }) => code);
  const originals = found.filter(({ page }) => page.language === main);
  for (const [at, language] of others.entries()) {
    const own = found.filter(({ page }) => page.language === language);
    const known = new Set(own.map(({ page }) => page.own.toLowerCase()));
    if (!own.length) continue;
    for (const { page, order, parts } of originals) {
      if (known.has(page.own.toLowerCase())) continue;
      known.add(page.own.toLowerCase());
      const path = toAddress(`${language}/${decode(page.own)}`);
      found.push({ page: { ...page, path, language, original: page }, order: [at + 1, order[1], order[2]], parts });
    }
  }
  found.sort((a, b) => {
    for (const at of [0, 1, 2] as const) if (a.order[at] !== b.order[at]) return a.order[at] < b.order[at] ? -1 : 1;
    return byName(a.parts, b.parts) || (a.page.file < b.page.file ? -1 : 1);
  });
  const pages = found.map(({ page }) => page);

  for (const [path, { key, name }] of side)
    if (!named.has(path))
      problems.push({ file: settings.file!, message: `"side.${key}" names "${name}", but there is no such page` });
  const taken = new Map<string, Page>();
  const names = new Map<string, Page>();
  for (const page of pages) {
    // On many disks two names that differ only in capitals are one file.
    const first = names.get(page.own.toLowerCase()) ?? page;
    names.set(first.own.toLowerCase(), first);
    if (first.own !== page.own && first.language !== page.language)
      problems.push({
        file: relative(folder, page.file),
        message: `is no translation of ${relative(folder, first.file)}, since their names differ in capitals`,
      });
    const key = page.path.toLowerCase();
    const other = taken.get(key);
    if (other)
      problems.push({
        file: relative(folder, page.file),
        message: `has the address ${page.path}, as ${relative(folder, other.file)} has`,
      });
    else taken.set(key, page);
  }
  return { pages, problems, leftOut };
}
