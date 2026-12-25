import type { Section } from '../markdown/index.js';
import type { PageData } from './search.js';

/** The data that the search of a language reads: the pages in it, each with its sections. `base` is that of the site. */
export function makeIndex(
  pages: { path: string; language: string; title: string; sections: Section[] }[],
  language: string,
  base: string,
): PageData[] {
  return pages
    .filter((page) => page.language === language)
    .map(({ path, title, sections }) => [
      title,
      base + path.slice(1),
      sections.map(({ id, heading, text, names }) => [id, heading === title && !id ? '' : heading, text, names]),
    ]);
}
