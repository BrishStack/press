import type { Section } from '../markdown/index.js';
import type { PageData } from './search.js';

/**
 * The data that the search of a language reads: the pages in it, each with its sections. Guides that nobody has
 * translated yet are among them: else a reader would think that there is none. `base` is that of the site.
 */
export function makeIndex(
  pages: { path: string; language: string; title: string; sections: Section[]; original?: { language: string } }[],
  language: string,
  base: string,
): PageData[] {
  return pages
    .filter((page) => page.language === language)
    .map(({ path, title, sections, original }): PageData => {
      const own = sections.map(({ id, heading, text, names }): PageData[2][0] => {
        return [id, heading === title && !id ? '' : heading, text, names];
      });
      const href = base + path.slice(1);
      return original ? [title, href, own, original.language] : [title, href, own];
    });
}
