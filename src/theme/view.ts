import type { Renderable } from '@brishstack/js';
// Brings the types of the elements in JSX.
import type {} from '@brishstack/web';
import type { Heading } from '../markdown/heading.js';
import type { Texts } from './texts.js';

export interface PageLink {
  text: string;
  /** The language of that text, when it is not the one of the page. */
  language?: string | undefined;
  href: string;
  /** `page` for the page itself, `true` for a part of the site that it is in. */
  current?: 'page' | 'true' | undefined;
  /** A second thing to say about it, such as the address of a package. */
  note?: string | undefined;
}
export interface PageGroup {
  /** None for pages that stand in no group. */
  text?: string | undefined;
  /** The language of its name, when it is not the one of the page. */
  language?: string | undefined;
  links: PageLink[];
}
export interface LanguageLink extends PageLink {
  /** Such as `bn`. */
  code: string;
  /** The texts of the theme in that language. */
  texts: Texts;
  /** Whether the page there has the same sections as this one, under the same names. */
  sameSections: boolean;
}

/** All that a part of the page can show. Every part gets the whole of it. Texts in it are not yet escaped. */
export interface View {
  kind: 'guide' | 'home' | 'missing';
  /** The name of the site. */
  site: string | undefined;
  /** The address of the first page in this language. */
  home: string;
  title: string;
  /** Empty when there is none. */
  description: string;
  /** The guide as HTML, ready to be used. Empty when the page comes from no guide. */
  html: string;
  headings: Heading[];
  /** Such as `bn`. */
  language: string;
  /** The language of the title and the guide: another one than `language` while it is not translated into that. */
  textLanguage: string;
  texts: Texts;
  /** The line above the header, from the settings. */
  notice: string | undefined;
  /** The links at the top. */
  nav: PageLink[];
  /** This page in every language of the site. Empty when there is only one. */
  languages: LanguageLink[];
  /** The side list. */
  groups: PageGroup[];
  before: PageLink | undefined;
  next: PageLink | undefined;
  /** The day the guide was last changed, such as `2026-03-04`. Only with `updated` in the settings. */
  updated: string | undefined;
  /** Where the guide can be edited. */
  edit: string | undefined;
  /** The address of the guide as Markdown. */
  markdown: string | undefined;
  parts: Parts;
}

/** Draws a part of the page. It runs while the site is built, never in the browser. */
export type Part = (view: View) => Renderable;

export interface Parts {
  /** The whole page, with the others in it. */
  Layout: Part;
  Header: Part;
  /** Opens the search. */
  SearchButton: Part;
  /** This page in the other languages. */
  Languages: Part;
  /** Light, dark, or as the device. */
  ThemeButton: Part;
  Side: Part;
  OnThisPage: Part;
  Pager: Part;
  Home: Part;
  Missing: Part;
  /** Stands below all else. That of the theme draws nothing. */
  Footer: Part;
}
