import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { asNamed, decode, isInside, realPath, toAddress, toPath } from '../address.js';
import type { Settings, SiteSource } from '../config/index.js';
import type { Target } from '../markdown/index.js';
import { isIndex, type LeftOut, type Page, place } from './find.js';
import { firstPages } from './site.js';
import { pictureSize, pictureType } from './picture.js';

/** Where something leads, or why it cannot. */
export type Answer = Target & { problem?: string };

/** `javascript:` and `data:` are not among them. */
const ALLOWED = ['http', 'https', 'mailto', 'tel'];

/** The scheme as a browser sees it, which leaves out spaces and control characters. */
function schemeOf(href: string): string | undefined {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is looked for.
  return /^([a-z][a-z\d+.-]*):/i.exec(href.replace(/[\u0000-\u0020\u007f-\u00a0]/g, ''))?.[1]?.toLowerCase();
}

/** Where the repository of a source is shown, and its guides there, told by the address where these are edited. */
function hostOf({ edit }: SiteSource): { root: string; guides: string } | undefined {
  // The repository starts after `edit` and the name of the branch.
  const [, host, branch, folder] = /^(https?:\/\/[^?#]+?\/)edit\/([^/?#]+\/)([^?#]*):path$/.exec(edit ?? '') ?? [];
  if (!host) return undefined;
  const root = `${host}blob/${branch}`;
  return { root: new URL(root).href, guides: new URL(root + folder).href };
}

/** Where a file of the repository is shown. */
function hostAddress(source: SiteSource, file: string): string | undefined {
  const host = hostOf(source);
  if (!host) return undefined;
  const path = relative(source.from, file).split(/[\\/]/).map(encodeURIComponent).join('/');
  const { href } = new URL(host.guides + path);
  return href.startsWith(host.root) ? href : undefined;
}

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/**
 * Finds the address of every link and picture, and keeps which pictures the site needs. `out` is its folder. `onOutside`
 * hears of each file outside the sources that a guide links to, also of one that is not there.
 */
export function createLinks(
  settings: Settings,
  pages: Page[],
  { out, onOutside, leftOut = [] }: { out?: string; onOutside?: (file: string) => void; leftOut?: LeftOut[] } = {},
) {
  const { base, folder, site } = settings;
  const main = settings.languages[0]!.code;
  const show = (file: string) => relative(folder, file);
  const inSite = (path: string) => base + path.slice(1);
  /** For a text that may be read elsewhere, once it is known where the site will be. */
  const whole = (href: string) => (site ? site + href : undefined);
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const firsts = firstPages(settings, pages);
  /** The same page in another language. */
  const inLanguage = ({ own }: Page, language: string) => byPath.get(toAddress(`${language}/${decode(own)}`));
  /** By file, and by folder for the page of one. A file can be in two sources. */
  const byFile = new Map<string, Page[]>();
  const add = (file: string, page: Page) => {
    const key = file.normalize('NFC');
    byFile.set(key, [...(byFile.get(key) ?? []), page]);
  };
  for (const page of pages) {
    if (page.original) continue;
    add(page.file, page);
    if (isIndex(page.file)) add(dirname(page.file), page);
  }
  const byLeftOut = new Map(leftOut.map((each) => [each.file.normalize('NFC'), each]));
  const pictures = new Map<string, string>();
  const taken = new Map<string, { path: string; file: string; real: string }>();
  const sizes = new Map<string, Answer>();

  function toPage(page: Page, rest: string, here: boolean): Answer {
    const at = rest.indexOf('#');
    const id = at < 0 ? '' : decode(rest.slice(at + 1)).normalize('NFC');
    // `#` and `#top` are the top of every page.
    if (id && id !== 'top' && !page.headings.some((heading) => heading.id === id))
      return { problem: `there is no section "#${id}" in ${show(page.file)}` };
    const end = at < 0 ? rest : rest.slice(0, at + 1) + encodeURIComponent(id);
    if (here) return { href: end };
    return { href: inSite(page.path) + end, plain: `${site}${inSite((page.original ?? page).path)}index.md${end}` };
  }

  /** To a page, or for a reader of another language to the one that has its place there. */
  function toOwn(page: Page, rest: string, language?: string): Answer {
    const answer = toPage(page, rest, false);
    const own = language && page.language === main ? inLanguage(page, language) : undefined;
    if (answer.problem || !own) return answer;
    // A translation may have other sections.
    const same = toPage(own, rest, false);
    return same.problem ? toPage(own, rest.replace(/#.*$/s, ''), false) : same;
  }

  /** The page for a translation that is linked to, but not there yet. */
  function findUntranslated(file: string, { language, source: own }: Page): Page | undefined {
    if (language === main) return undefined;
    // A file can be in two sources: first the one of the page.
    for (const source of [own, ...settings.sources]) {
      const { language: other, rest } = place(settings, source, file);
      if (other !== language || !isInside(source.from, file)) continue;
      const originals = byFile.get(join(source.from, rest).normalize('NFC'));
      const original = originals?.find((page) => page.source === source);
      if (original) return inLanguage(original, language);
    }
    return undefined;
  }

  /** The guide that is left out, for a translation also the original of one that is not there. */
  function findLeftOut(file: string, { language, source: own }: Page): LeftOut | undefined {
    const there = byLeftOut.get(file.normalize('NFC'));
    if (there || language === main) return there;
    for (const source of [own, ...settings.sources]) {
      const { rest } = place(settings, source, file);
      const original = byLeftOut.get(join(source.from, rest).normalize('NFC'));
      if (original?.source === source) return original;
    }
    return undefined;
  }

  const hosts = settings.sources.map((source) => ({ source, guides: hostOf(source)?.guides }));
  /** The page of a guide by its address in the repository, for one that is read there too. */
  function hosted(href: string, language?: string): Answer | undefined {
    if (!URL.canParse(href)) return undefined;
    const url = new URL(href);
    // With a question or a line, it is the file that is meant.
    if (url.search || /^#L\d/.test(url.hash)) return undefined;
    const [address = ''] = url.href.split('#');
    for (const { source, guides } of hosts) {
      if (!guides || !address.startsWith(guides)) continue;
      const file = join(source.from, decode(address.slice(guides.length)));
      const page = byFile.get(file.normalize('NFC'))?.find((each) => each.source === source);
      if (page) return toOwn(page, href.replace(/^[^#]*/, ''), language);
    }
    return undefined;
  }

  /** Takes a picture into the site. */
  function copy(page: Page, file: string): Answer {
    const { rest, address } = place(settings, page.source, file);
    const path = address(rest).slice(0, -1);
    const key = path.toLowerCase();
    const real = realPath(file);
    if (out && isInside(out, real))
      return { problem: `"${relative(dirname(page.file), file)}" is in the output folder. Keep it with the guides` };
    if (!isInside(realPath(page.source.from), real))
      return {
        problem: `"${relative(dirname(page.file), file)}" is a symbolic link that leads out of the folder of its guides`,
      };
    const named = asNamed(page.source.from, file);
    if (named !== file) {
      const [as, is] = [file, named].map((each) => toPath(relative(dirname(page.file), each)));
      return { problem: `"${as}" is named "${is}". Capitals matter on most servers` };
    }
    // The same file may be written in two ways, with a letter such as ড় typed the other way.
    const first = taken.get(key) ?? { path, file, real };
    if (first.real !== real) return { problem: `${show(file)} has the address ${path}, as ${show(first.file)} has` };
    taken.set(key, first);
    pictures.set(first.path, first.file);
    return { href: inSite(first.path), plain: whole(inSite(first.path)) };
  }

  /** An address of the site itself, such as `/ui/select#size`. */
  function address(href: string, language?: string): Answer {
    const [, path = '', rest = ''] = /^([^?#]*)(.*)$/s.exec(href)!;
    const to = toAddress(decode(path));
    const page = byPath.get(to);
    if (page) return toOwn(page, rest, language);
    // A first page that press makes. It has no sections.
    return firsts.has(to) && !/#./.test(rest)
      ? { href: inSite(to) + rest, plain: whole(inSite(to) + rest) }
      : { problem: `there is no page at ${decode(path)}` };
  }

  function link(from: Page, href: string): Answer {
    const scheme = schemeOf(href);
    // What stands in for a translation leads on to others in its own language.
    const language = from.original && from.language;
    if (scheme)
      return ALLOWED.includes(scheme)
        ? (hosted(href, language) ?? { href })
        : { problem: `a link to "${scheme}:" is not allowed` };
    if (!href) return { problem: 'a link leads nowhere' };
    if (href.startsWith('//')) return { href };
    if (href.startsWith('/')) return address(href, language);

    const [, path = '', rest = ''] = /^([^?#]*)(.*)$/s.exec(href)!;
    if (!path) return toPage(from, rest, true);
    const file = resolve(dirname(from.file), decode(path));
    const found = byFile.get(file.normalize('NFC'));
    const page = found?.find(({ source }) => source === from.source) ?? found?.[0];
    if (page) return toOwn(page, rest, language);
    const untranslated = findUntranslated(file, from);
    if (untranslated) return toPage(untranslated, rest, false);
    const left = findLeftOut(file, from);
    if (left) {
      const there = hostAddress(left.source, left.file);
      return there
        ? { href: there + rest }
        : {
            problem: `"${decode(path)}" is left out by "without". With "edit" in its source, the link leads to its file`,
          };
    }
    if (!isInside(from.source.from, file)) onOutside?.(file);
    if (!existsSync(file) || isMisspelt(file)) return { problem: `there is no "${decode(path)}"` };
    if (isFile(file) && pictureType(file) && isInside(from.source.from, file)) return copy(from, file);
    const shown = hostAddress(from.source, file);
    if (shown) return { href: shown + rest };
    return {
      problem: `"${decode(path)}" is not a guide of this site. With "edit" in its source, a link leads to files of the same repository`,
    };
  }

  /** A guide that is there, but under other capitals: some disks find it, GitHub and the site do not. */
  const names = new Set([...byFile.keys(), ...byLeftOut.keys()].map((file) => file.toLowerCase()));
  const isMisspelt = (file: string) => names.has(file.normalize('NFC').toLowerCase());

  function picture(from: Page, href: string): Answer {
    const scheme = schemeOf(href);
    if (scheme) return /^https?$/.test(scheme) ? { href } : { problem: `a picture from "${scheme}:" is not allowed` };
    if (href.startsWith('//')) return { href };
    if (href.startsWith('/')) return { problem: `write "${href}" as seen from the guide, such as "./picture.png"` };
    const [, path = '', rest = ''] = /^([^?#]*)(.*)$/s.exec(href)!;
    const name = decode(path);
    const file = resolve(dirname(from.file), name);
    if (!isFile(file)) return { problem: `there is no picture "${name}"` };
    const type = pictureType(file);
    if (!type) return { problem: `"${name}" is not a picture of a kind that press knows` };
    if (!isInside(from.source.from, file)) return { problem: `"${name}" is outside the folder of its guides` };
    let size = sizes.get(file);
    if (!size) {
      size = pictureSize(readFileSync(file), type) ?? { problem: `the size of "${name}" cannot be read` };
      sizes.set(file, size);
    }
    const copied = copy(from, file);
    if (size.problem || copied.problem) return { problem: (size.problem ?? copied.problem)! };
    return { ...size, href: copied.href + rest, plain: copied.plain && copied.plain + rest };
  }

  return { link, picture, address, pictures };
}
