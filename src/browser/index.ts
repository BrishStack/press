// The script of every page. The pages work without it: each part here finds what it needs, or does nothing.
import { code, page } from './code.js';
import { find } from './find.js';
import { headings } from './headings.js';
import { menus } from './menus.js';
import { scrollers } from './scrollers.js';
import { search } from './search.js';
import { single } from './single.js';
import { tabs } from './tabs.js';
import { theme } from './theme.js';

// Once: a page that is moved to without a reload may bring the script of its live examples, which has all this too.
const { dataset } = document.documentElement;
if (!dataset.js)
  for (const start of [theme, menus, code, page, tabs, scrollers, headings, search, find, single]) start();
dataset.js = 'on';
