import { createHash } from 'node:crypto';
import { escapeHtml } from '@brishstack/web/server';
import type { Settings } from '../config/index.js';
import { fail } from '../fail.js';
import { escapeText, inLink } from '../markdown/write.js';
import type { Page } from '../pages/find.js';
import { firstPages, say } from '../pages/site.js';
import type { View } from '../theme/view.js';

const quoted = (text: string) => escapeHtml(text, true);
const jsonLd = (data: Record<string, unknown>) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
/** What a sitemap can hold. */
const MOST_ADDRESSES = 50_000;
const MOST_BYTES = 50_000_000;

/** What the site tells others about its pages: search engines, sites that show a link to it, and tools that read text. */
export function createShare(settings: Settings, pages: Page[]) {
  const { base, languages, picture, site, title } = settings;
  const whole = (path: string) => site + base + path.slice(1);

  /** The languages that a page is really there in, by its address without one. */
  const versions = new Map<string, { code: string; path: string }[]>();
  const add = (own: string, code: string, path: string) =>
    versions.set(own, [...(versions.get(own) ?? []), { code, path }]);
  for (const { own, language, path, original } of pages) if (!original) add(own, language, path);
  const known = new Set(pages.map(({ path }) => path));
  // Those that press makes.
  for (const [path, { code }] of firstPages(settings, pages)) if (!known.has(path)) add('/', code, path);

  /** The addresses of a page in all its languages, when there are several. */
  function alternates(own: string): { code: string; href: string }[] {
    const all = versions.get(own) ?? [];
    if (!site || all.length < 2) return [];
    const links = all.map(({ code, path }) => ({ code, href: whole(path) }));
    const main = all.findIndex(({ code }) => code === languages[0]!.code);
    return main < 0 ? links : [...links, { code: 'x-default', href: links[main]!.href }];
  }

  /** The picture for other sites. A new one gets a new name, since they keep the old one. */
  const file =
    picture && `assets/share-${createHash('sha256').update(picture.data).digest('hex').slice(0, 10)}.${picture.type}`;

  /** What the head of a page says. `path` is its address, and `page` its guide if it has one. */
  function head({ kind, title: name, description, textLanguage, updated }: View, path: string, page?: Page): string[] {
    if (kind === 'missing') return [];
    // A guide that is not translated is only in one place for a search engine.
    const { path: at, own } = page?.original ?? page ?? { path, own: '/' };
    const { language, region } = new Intl.Locale(textLanguage).maximize();
    const about: Record<string, string | number | undefined> = {
      'og:type': kind === 'home' ? 'website' : 'article',
      'og:title': name,
      'og:description': description,
      'og:site_name': title,
      'og:locale': region && `${language}_${region}`,
      'og:url': site && whole(at),
      ...(picture && {
        'og:image': whole(`/${file}`),
        'og:image:width': picture.width,
        'og:image:height': picture.height,
        'og:image:alt': say(picture.text, textLanguage),
      }),
    };
    const structured: Record<string, unknown> =
      kind === 'home'
        ? {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: title ?? name,
            ...(description && { description }),
            ...(site && { url: whole(at) }),
            inLanguage: textLanguage,
          }
        : {
            '@context': 'https://schema.org',
            '@type': 'TechArticle',
            headline: name,
            ...(description && { description }),
            ...(site && { url: whole(at) }),
            inLanguage: textLanguage,
            ...(updated && { dateModified: updated }),
            ...(title && { isPartOf: { '@type': 'WebSite', name: title, ...(site && { url: whole('/') }) } }),
          };
    return [
      ...(site || page?.original ? [`<link rel="canonical" href="${quoted(whole(at))}">`] : []),
      ...(page?.original ? [] : alternates(own)).map(
        ({ code, href }) => `<link rel="alternate" hreflang="${quoted(code)}" href="${quoted(href)}">`,
      ),
      ...(page
        ? [`<link rel="alternate" type="text/markdown" href="${quoted(`${base}${at.slice(1)}index.md`)}">`]
        : []),
      ...Object.entries(about)
        .filter(([, content]) => content)
        .map(([property, content]) => `<meta property="${property}" content="${quoted(String(content))}">`),
      // The rest it takes from the lines above.
      `<meta name="twitter:card" content="${picture ? 'summary_large_image' : 'summary'}">`,
      jsonLd(structured),
    ];
  }

  /** The list of all addresses for search engines. Nothing when nobody said where the site will be. */
  function sitemap(): string | undefined {
    if (!site) return undefined;
    const xml = (text: string) => quoted(text).replaceAll("'", '&apos;');
    const urls = [...versions].flatMap(([own, all]) => {
      const links = alternates(own).map(
        ({ code, href }) => `<xhtml:link rel="alternate" hreflang="${xml(code)}" href="${xml(href)}"/>\n`,
      );
      return all.map(({ path }) => `<url>\n<loc>${xml(whole(path))}</loc>\n${links.join('')}</url>\n`);
    });
    const text = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('')}</urlset>
`;
    // shortcut: one file; a list of several when a site is ever that large.
    if (urls.length > MOST_ADDRESSES || Buffer.byteLength(text) > MOST_BYTES)
      fail(
        `the site has ${urls.length} pages, too many for one sitemap.xml: it can have ${MOST_ADDRESSES}, in 50 MB. Leave "site" out`,
      );
    return text;
  }

  /** `llms.txt`: what the site is, and where the text of each guide is, in the groups of the side lists. */
  function list(contents: { text: string; pages: Page[] }[]): string {
    const line = (text: string) => escapeText(text.replace(/\s+/g, ' '));
    const first = pages.find(({ path }) => path === '/');
    const lines = [`# ${line(title ?? first?.title ?? languages[0]!.texts.home)}`];
    if (first?.description) lines.push('', `> ${line(first.description)}`);
    for (const { text, pages: inside } of contents) {
      lines.push('', `## ${line(text)}`, '');
      for (const page of inside) {
        const about = page.description && `: ${line(page.description)}`;
        lines.push(
          `- [${line(page.title).replace(/(?<!\\)[[\]]/g, '\\$&')}](${inLink(`${whole(page.path)}index.md`)})${about}`,
        );
      }
    }
    return `${lines.join('\n')}\n`;
  }

  return { head, sitemap, list, picture: file && ([file, { text: picture.data }] as const) };
}
