import { OnThisPage, Pager } from './guide.js';
import { Header, Languages, SearchButton, ThemeButton } from './header.js';
import { Home, Missing } from './home.js';
import { Layout } from './layout.js';
import { Side } from './side.js';
import type { Part, Parts } from './view.js';

export type { Texts } from './texts.js';
export type { LanguageLink, PageGroup, PageLink, Part, Parts, View } from './view.js';
/** What stands below all else: nothing, as it is different for every site. */
export const Footer: Part = () => null;
export { Header, Home, Languages, Layout, Missing, OnThisPage, Pager, SearchButton, Side, ThemeButton };

/** The parts of the theme by name, in place of which the settings can put others. */
export const parts: Parts = {
  ...{ Layout, Header, SearchButton, Languages, ThemeButton },
  ...{ Side, OnThisPage, Pager, Home, Missing, Footer },
};
