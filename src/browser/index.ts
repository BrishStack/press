// The script of every page. The pages work without it: each part here finds what it needs, or does nothing.
import { code, page } from './code.js';
import { headings } from './headings.js';
import { menus } from './menus.js';
import { scrollers } from './scrollers.js';
import { search } from './search.js';
import { tabs } from './tabs.js';
import { theme } from './theme.js';

for (const start of [theme, menus, code, page, tabs, scrollers, headings, search]) start();
document.documentElement.dataset.js = 'on';
