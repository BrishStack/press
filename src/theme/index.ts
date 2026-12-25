import { OnThisPage, Pager } from './guide.js';
import { Header } from './header.js';
import { Home, Missing } from './home.js';
import { Layout } from './layout.js';
import { Side } from './side.js';
import type { Parts } from './view.js';

export type { Texts } from './texts.js';
export type { LanguageLink, PageGroup, PageLink, Part, Parts, View } from './view.js';
export { Header, Home, Layout, Missing, OnThisPage, Pager, Side };

/** The parts of the theme by name, in place of which the settings can put others. */
export const parts: Parts = { Layout, Header, Side, OnThisPage, Pager, Home, Missing };
