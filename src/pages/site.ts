import { relative } from 'node:path';
import { decode, toAddress } from '../address.js';
import type { NavLink, SideGroup, Words } from '../config/define.js';
import type { Settings, SiteLanguage } from '../config/index.js';
import type { PageGroup, PageLink, View } from '../theme/view.js';
import { commitDays } from './dates.js';
import { fromName, type Page } from './find.js';

/** A name in one language, or in the first one it is given in. */
export const say = (words: Words, language: string): string =>
  typeof words === 'string' ? words : (words[language] ?? Object.values(words)[0]!);

/** The address of the first page of each language: the first one, and the others that have pages. */
export function firstPages({ languages }: Settings, pages: Page[]): Map<string, SiteLanguage> {
  const used = languages.filter(({ code }, at) => !at || pages.some(({ language }) => language === code));
  return new Map(used.map((language) => [language === languages[0] ? '/' : toAddress(language.code), language]));
}

/** Works out what stands around the text of each page: lists, links and names. */
export function createSite(settings: Settings, pages: Page[]) {
  const { base, title: site, languages, parts, nav, notice } = settings;
  const inSite = (path: string) => base + path.slice(1);
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const firsts = firstPages(settings, pages);
  const main = languages[0]!;
  const homeOf = new Map([...firsts].map(([path, { code }]) => [code, path]));

  const days = new Map(settings.updated ? settings.sources.flatMap(({ from }) => [...commitDays(from)]) : []);

  /** The guides at one address in one language, also of several sources: what the side list shows. */
  const sections = new Map<string, Page[]>();
  const sectionOf = ({ language, source }: Pick<Page, 'language' | 'source'>) => `${language} ${toAddress(source.at)}`;
  for (const page of pages) {
    const key = sectionOf(page);
    sections.set(key, [...(sections.get(key) ?? []), page]);
  }

  /** A section in the groups of the settings; what they leave out is grouped by folder. */
  function group(section: Page[]): { text: string | undefined; language?: string | undefined; pages: Page[] }[] {
    const groups = new Map<SideGroup | string | undefined, Page[]>();
    const loose = section.filter((page) => !page.group);
    for (const page of section) {
      // One page alone in a folder needs no name above its own.
      const alone = loose.filter(({ folder }) => folder === page.folder).length === 1;
      const key = page.group ?? (alone ? undefined : page.folder);
      groups.set(key, [...(groups.get(key) ?? []), page]);
    }
    return [...groups].map(([key, inside]) => {
      if (typeof key === 'object') return { text: say(key.text, inside[0]!.language), pages: inside };
      if (key === undefined) return { text: undefined, pages: inside };
      const index = inside.find(({ own, source }) => own === toAddress(`${source.at}/${key}`));
      return { text: index?.title ?? fromName(key), language: index?.original?.language, pages: inside };
    });
  }
  const grouped = new Map([...sections].map(([key, section]) => [key, group(section)]));

  /** The parts of the site that a page is in: the folder just below its source, and the source. */
  function partsOf(page: Page | undefined): string[] {
    if (!page) return [];
    const { source, folder = '', language } = page;
    return [`${source.at}/${folder}`, source.at].map((path) => toAddress(`${decode(homeOf.get(language)!)}/${path}`));
  }

  /** The links at the top. A page in the language itself comes before the one that the settings name. */
  function navLinks(code: string, path: string): PageLink[] {
    const links = nav.map(({ text, to }: NavLink) => {
      if (!to.startsWith('/')) return { text: say(text, code), href: new URL(to).href, inside: '' };
      const [, address = '', rest = ''] = /^([^?#]*)(.*)$/s.exec(to)!;
      const named = toAddress(decode(address));
      const own = toAddress(decode(homeOf.get(code)!) + decode(named));
      const target = byPath.has(own) || firsts.has(own) ? own : named;
      // The page in this language may have no such section.
      const id = decode(rest.replace(/^[^#]*#?/, '')).normalize('NFC');
      const has =
        !id || id === 'top' || target === named || byPath.get(target)?.headings.some((each) => each.id === id);
      const href = inSite(target) + (has ? rest : rest.replace(/#.*$/s, ''));
      return { text: say(text, code), href, inside: target };
    });
    // The one that leads nearest to the page: above it, or else into the same part of the site. The first pages are only
    // ever themselves: everything is below them.
    const near = [
      ...links.map((link) => ({ link, above: link.inside })),
      ...links.flatMap((link) => partsOf(byPath.get(link.inside)).map((above) => ({ link, above }))),
    ]
      .filter(({ link, above }) => above && (link.inside === path || (!firsts.has(above) && path.startsWith(above))))
      .sort((a, b) => b.above.length - a.above.length)[0]?.link;
    return links.map((link) => ({
      text: link.text,
      href: link.href,
      current: link !== near ? undefined : link.inside === path ? 'page' : 'true',
    }));
  }

  /** The sections of a page. Two with the same ones have them under the same names. */
  const sectionsIn = (page: Page | undefined) => page?.headings.map(({ id }) => id).join(' ');

  function draw(language: SiteLanguage, path: string, own: string): View {
    const { code, texts } = language;
    const here = sectionsIn(byPath.get(path));
    return {
      kind: 'guide',
      site,
      home: inSite(homeOf.get(code)!),
      title: '',
      description: '',
      html: '',
      headings: [],
      language: code,
      textLanguage: code,
      texts,
      notice: notice === undefined ? undefined : say(notice, code),
      nav: navLinks(code, path),
      languages:
        firsts.size < 2
          ? []
          : [...firsts].map(([first, each]) => {
              const same = byPath.get(toAddress(decode(first) + decode(own)));
              return {
                text: each.name,
                code: each.code,
                texts: each.texts,
                href: inSite(same?.path ?? first),
                sameSections: each !== language && !!same && sectionsIn(same) === here,
                current: each === language ? 'true' : undefined,
              };
            }),
      groups: [],
      before: undefined,
      next: undefined,
      updated: undefined,
      edit: undefined,
      markdown: undefined,
      parts,
    };
  }

  const toLink = (page: Page, current?: Page): PageLink => ({
    text: page.title,
    language: page.original?.language,
    href: inSite(page.path),
    current: page === current ? 'page' : undefined,
  });

  /** A guide. `html` is what `render` made of it. */
  function guide(page: Page, html: string): View {
    const groups = grouped.get(sectionOf(page))!;
    const order = groups.flatMap((each) => each.pages);
    const at = order.indexOf(page);
    const { title, description, headings, source, file } = page;
    const path = relative(source.from, file).split(/[\\/]/).map(encodeURIComponent).join('/');
    return {
      ...draw(languages.find(({ code }) => code === page.language)!, page.path, page.own),
      ...{ kind: page.home ? 'home' : 'guide', title, description, html, headings },
      textLanguage: (page.original ?? page).language,
      groups: groups.map(({ pages: inside, ...about }) => ({
        ...about,
        links: inside.map((each) => toLink(each, page)),
      })),
      before: at > 0 ? toLink(order[at - 1]!) : undefined,
      next: at + 1 < order.length ? toLink(order[at + 1]!) : undefined,
      updated: days.get(file),
      edit: source.edit?.replaceAll(':path', () => path),
      markdown: `${inSite((page.original ?? page).path)}index.md`,
    };
  }

  /** First pages for the languages whose guides have none: a list of what there is. */
  function homes(): Map<string, View> {
    const missing = [...firsts].filter(([path]) => !byPath.has(path));
    return new Map(
      missing.map(([path, language]) => {
        const all = [...sections.values()];
        const some = all.filter(([page]) => page!.language === language.code);
        // Guides in other languages only.
        const own = some.length ? some : all;
        const groups: PageGroup[] =
          own.length === 1
            ? group(own[0]!).map(({ pages: inside, ...about }) => ({
                ...about,
                links: inside.map((page) => toLink(page)),
              }))
            : [{ links: own.map((section) => sectionLink(section)) }];
        const view = draw(language, path, '/');
        return [path, { ...view, kind: 'home', title: site ?? language.texts.home, groups }];
      }),
    );
  }
  /** A source by the name of its first page, or of its address. */
  function sectionLink(section: Page[]): PageLink {
    const { source } = section[0]!;
    const index = section.find(({ own }) => own === toAddress(source.at));
    const last = decode(source.at).split('/').filter(Boolean).at(-1);
    const first = index ?? group(section)[0]!.pages[0]!;
    const text = index?.title ?? (last ? fromName(last) : first.title);
    const isName = !index && last !== undefined;
    return { ...toLink(first), text, language: isName ? undefined : first.original?.language, note: source.at };
  }

  /** All guides in the groups of the side lists, with the names of their language and source before that of the group. */
  function contents(): { text: string; pages: Page[] }[] {
    const all = new Map<string, Page[]>();
    for (const [key, section] of sections) {
      const { language } = section[0]!;
      const name = language === main.code ? undefined : languages.find(({ code }) => code === language)!.name;
      const source = section[0]!.source.at === '/' ? undefined : sectionLink(section).text;
      for (const { text, pages: inside } of grouped.get(key)!) {
        const own = inside.filter(({ original }) => !original);
        const title = [name, source, text].filter(Boolean).join(': ') || main.texts.pages;
        if (own.length) all.set(title, [...(all.get(title) ?? []), ...own]);
      }
    }
    return [...all].map(([text, inside]) => ({ text, pages: inside }));
  }

  /** What a server shows for an address that is not there. */
  const missing = (): View => ({
    ...draw(main, '', '/'),
    ...{ kind: 'missing', title: main.texts.missing },
  });

  return { guide, homes, missing, contents };
}
