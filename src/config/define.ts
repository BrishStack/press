// The settings as people write them. Kept apart from reading them, so that this entry needs no other package.
import type markdownIt from 'markdown-it';
import type { Texts } from '../theme/texts.js';
import type { Parts } from '../theme/view.js';

/** A name that readers see: one for every language, or one for each, such as `{ en: 'Forms', bn: 'ফর্ম' }`. */
export type Words = string | Record<string, string>;

export interface Source {
  /** The folder of the guides, as seen from the settings file. */
  from: string;
  /** The address its guides get, such as `/ui`. */
  at: string;
  /** Where a guide is edited, such as `https://github.com/me/tea/edit/main/docs/:path`. */
  edit?: string;
  /** Guides that are not on the site, or folders of them, such as `releasing`: names as in `side`. */
  without?: string[];
}

export interface SideGroup {
  text: Words;
  /** Names of guides without `.md`, as seen from the address of the group. */
  pages: string[];
}

export interface NavLink {
  text: Words;
  /** An address of this site, or one that starts with `https://`. */
  to: string;
}

export interface CodeTheme {
  /** A theme of VS Code, such as `./day.json`. */
  light: string;
  dark: string;
}

export interface SharedPicture {
  /** A PNG, JPEG, GIF or WebP file, as seen from the settings file. */
  from: string;
  /** What it shows, for those who cannot see it. */
  text: Words;
}

export interface Language {
  /** The name in the language itself. */
  name: string;
  /** The folder of its guides in each source. The first language has none. */
  from?: string;
  /** Texts of the theme to change, or to add for a language that press does not know. */
  texts?: Partial<Texts>;
}

/** A hook that configures the `markdown-it` instance used to render guides. */
export type MarkdownHook = (md: ReturnType<typeof markdownIt>) => void;

/** Info about the page being rendered, passed to the `head` hook. */
export interface HeadPage {
  /** Address of the page on the site, such as `/guide/start/`. */
  path: string;
  title: string;
  description: string;
  language: string;
  isHome: boolean;
  isMissing: boolean;
}

/** Extra HTML tags to include in `<head>` for a page. */
export type HeadHook = (page: HeadPage) => string[] | undefined;

/** Summary passed to `onBuilt` after a site build finishes writing files. */
export interface BuildSummary {
  /** Absolute path to the output directory. */
  outDir: string;
  /** Number of guide pages built. */
  pages: number;
  /** Number of live examples checked with TypeScript. */
  examples: number;
  /** The Content Security Policy the built site works under. */
  policy: string;
  /** Relative paths of files written to `outDir`. */
  files: string[];
}

/** Called after a site build finishes writing to disk. */
export type OnBuiltHook = (summary: BuildSummary) => void | Promise<void>;

export interface Config {
  /** The name of the site. */
  title?: string;
  /** Where the site will be, such as `https://docs.example.com`. What comes after it is `base`. */
  site?: string;
  /** The address the site is served under. Default: `/`. */
  base?: string;
  /** Default: `docs` at `/`. */
  sources?: Source[];
  /** The order of the guides under an address. Those it does not name come after, by name. */
  side?: Record<string, SideGroup[]>;
  /** By code, such as `en` or `bn`. The first one is that of the guides outside the folders of the others. */
  languages?: Record<string, Language>;
  /** Old addresses, and where they lead now. */
  moved?: Record<string, string>;
  /** A line above the header of every page, such as `Version 2 is out`. */
  notice?: Words;
  /** Tells below each guide when it was last changed, as git knows it. Default: `false`. */
  updated?: boolean;
  /** Enables client-side soft navigation between pages when supported. Default: `false`. */
  softNav?: boolean;
  /** The links at the top of every page. */
  nav?: NavLink[];
  /** A CSS file that changes the values of the theme, such as `./theme.css`. */
  theme?: string;
  /** The sign of the site in the tab of a browser: an SVG or PNG file, such as `./icon.svg`. */
  icon?: string;
  /** A JavaScript file for every page, such as `./site.js`. It is sent as it is. */
  script?: string;
  /** The colours of code. Default: those of GitHub. */
  codeTheme?: CodeTheme;
  /** What other sites show beside a link to a page. It needs `site`. */
  picture?: SharedPicture;
  /** Parts of the page to use in place of those of the theme. */
  parts?: Partial<Parts>;
  /** Configures the `markdown-it` instance used to render guides. */
  markdown?: MarkdownHook;
  /** Returns extra HTML lines to append inside `<head>` for each page. */
  head?: HeadHook;
  /** Runs after a build finishes writing files to disk. */
  onBuilt?: OnBuiltHook;
}

/** The settings of a site, for `press.config.ts`. */
export function defineConfig(config: Config): Config {
  return config;
}
