# Settings

Without settings, `press` takes the folder `docs`. For more, write `press.config.ts` next to `package.json`:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  title: 'Tea',
  sources: [
    { from: 'guide', at: '/' },
    { from: '../cups/docs', at: '/cups', edit: 'https://github.com/me/cups/edit/main/docs/:path' },
  ],
});
```

`press.config.js` and `press.config.mjs` work too. A name that is not a setting, or a wrong value, stops the build and is named.

| Setting | Does | Default |
| --- | --- | --- |
| `title` | the name of the site, after the title of each page | none |
| `site` | [where the site will be](#site), such as `https://docs.example.com` | none |
| `base` | the address the site is served under, such as `/docs` | `/` |
| `sources` | [the folders with guides](#sources) | `docs` at `/` |
| `side` | [the order of the pages](#side) | by name |
| `languages` | [the languages](#languages) | English |
| `moved` | [old addresses](#moved) | none |
| `nav` | [the links at the top](#nav) | none |
| `notice` | [a line above every page](#notice) | none |
| `updated` | [when a guide was last changed](#updated) | not told |
| `icon` | [the sign in the tab of the browser](#icon) | none |
| `script` | [a script for every page](#script) | none |
| `picture` | [the picture for other sites](#picture) | none |
| `theme` | [colours, corners and fonts](#theme) | black and white |
| `codeTheme` | [the colours of code](#codetheme) | those of GitHub |
| `parts` | [parts of the page of your own](#parts) | those of the theme |

## `site`

Where the site will be, without the `base`: `https://docs.example.com`. Search engines and other sites need whole addresses, so with it

- each page names its own address, and that of the same page in other languages,
- the build writes a `sitemap.xml`, for up to 50,000 pages,
- the site can have a [picture](#picture).

Without it everything else works.

## `sources`

| | |
| --- | --- |
| `from` | the folder, as seen from the settings file |
| `at` | the address its guides get |
| `edit` | where a guide is edited, with `:path` for the file. Every guide then has a link to it, but for those with `home: true` |
| `without` | [guides that are not on the site](#leave-guides-out) |

With `edit`, a link from a guide to another file of its repository, such as `../README.md`, leads to that file on GitHub. The address needs `/edit/`, the branch, and `:path` at its end.

It works the other way too: a link to a guide of the site by its address on GitHub, such as `https://github.com/me/cups/blob/main/docs/small.md#size`, leads to its page. So guides of several repositories can link to each other, and read well on GitHub. The `#section` must be there. An address with a line, such as `#L10`, or with a `?`, still leads to GitHub.

Two guides cannot have the same address. The build stops and names both.

The list at the side shows the guides of one address. So two folders with the same `at` share one list, and folders with different ones have a list each. Lead from one list to another with [`nav`](#nav).

### Leave guides out

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  sources: [{ from: 'docs', at: '/cups', without: ['releasing', 'decisions'] }],
});
```

Some guides are only for people who change the project. Name them in `without`, as in [`side`](#side): `releasing` is `releasing.md`, and `decisions` is that folder with all in it. `decisions/index` is only the page of the folder. They are left out in every language, and are nowhere on the site: not in a list, the search or `llms.txt`. `bspress check` does not look at them. A name that fits nothing stops the build.

A link to such a guide leads to its file on GitHub. That needs `edit`. Without it the build stops and names the link.

## `side`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  side: {
    '/forms': [
      { text: 'Choosing', pages: ['checkbox', 'select'] },
      { text: 'Writing', pages: ['input'] },
    ],
  },
});
```

The key is an address, and `pages` are the names of guides below it, without `.md`. `index` is the page of the folder itself. Guides you do not name come after the others, by name, and numbers count as numbers: `2-cups` comes before `10-water`. A folder of them is a group too, named after its `index.md`, or after the folder.

In a list of more than 40 pages the groups are folded, all but the one of the page.

A list of more than 40 pages shows how many each group has, and gets a field above it to find a page by its name. The `F` key leads to it.

## `languages`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn' },
  },
});
```

The first language is that of the guides themselves. Each other one has a folder of its own in the sources, here `bn`, with the same names in it:

| File | Address |
| --- | --- |
| `docs/forms/select.md` | `/forms/select/` |
| `docs/bn/forms/select.md` | `/bn/forms/select/` |

With several sources, the language still comes first: `/bn/cups/small/`. Pages in Arabic, Hebrew and the like run from right to left. With pages in more than one language, each page has a list at the top that leads to the same page in the others. When both pages have the same sections, it also keeps the `#section` of the address.

### Guides that are not translated

You can translate one guide after another. One that is missing in a language is there all the same: at its address in that language, in the words of the first language, with a line at the top that says so. Links, the list at the side and the search lead to it. For search engines it is only the original. Once you add the translation, it takes that place.

It does not work the other way: a guide that is only in a later language is shown in that one alone. From there, the list of languages leads to the first page of the others.

A translation has the name of its original, with the same capitals. `docs/Tea.md` and `docs/bn/tea.md` stop the build.

A link in a translated guide can name the file next to it, such as `water.md`, also when that one is not translated yet. A link to the original itself, such as `../water.md`, leads to the original.

The words around the guides, such as "Next", come in English and Bangla. Change them, or add those of another language, with `texts`. What you leave out stays English:

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: {
    en: { name: 'English', texts: { onThisPage: 'In this guide' } },
    de: { name: 'Deutsch', from: 'de', texts: { next: 'Weiter', before: 'Zurück' } },
  },
});
```

Your editor lists the names. `untranslated` is the line above a guide that is not translated. In `checked`, `:packages` is the place of the packages. In `results` and `bestResults`, `:count` is the number of results, and `:shown` how many of them are shown. `someResults` is the line above results that have only some of the words. The `text` of a group or a link can be given for each language too: `{ en: 'Forms', bn: 'ফর্ম' }`.

## `moved`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  moved: {
    '/old-name': '/new-name',
    '/shop': 'https://shop.example.com/',
  },
});
```

The old address gets a small page that leads to the new one. An address of this site must be there, with its `#section`.

## `nav`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  nav: [
    { text: 'Guide', to: '/start' },
    { text: 'GitHub', to: 'https://github.com/me/tea' },
  ],
});
```

The links at the top of every page. An address of this site must be there. A page in another language leads to that page in its own language, when there is one, and to the `#section` when that page has it too.

A link is marked on the page it leads to, and on all pages in the same part of the site: those below its address, in the same folder of a source, or in the same source. So `/cups/small` stands for all of `/cups`. When several links fit, the nearest one is marked, then the first. A link to a page right below `/` stands for that page and those below it.

## `notice`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ notice: 'Version 2 is out.' });
```

A line of plain text above the header of every page. It can be given [for each language](#languages). For a link in it, write a [`Header`](#parts) of your own. Such a `Header` must draw the line itself: it is `view.notice`.

## `updated`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ updated: true });
```

Tells below each guide on which day it was last changed. The day is that of its last commit in git, so a guide that was never committed has none. The build needs the whole history of the repository: many build servers fetch only the newest commit, and then no day is told. In GitHub Actions, give `actions/checkout` the option `fetch-depth: 0`.

## `icon`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ icon: './icon.svg' });
```

The sign of the site in the tab of the browser: an SVG or PNG file, as seen from the settings file. An SVG can have its own colours for dark, with `@media (prefers-color-scheme: dark)` in a `<style>` in it.

## `script`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ script: './site.js' });
```

A JavaScript file, as seen from the settings file, that runs on every page once the page is there. It is sent as it is, so write what browsers understand, in one file. Its address changes with its text, so nobody runs an old one. Keep it small, and let the page work without it.

To style the site and to change its parts you need no script: see [`theme`](#theme) and [`parts`](#parts). For something that moves in one guide, use a [live example](writing.md#live-examples).

## `picture`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  site: 'https://docs.example.com',
  picture: { from: './share.png', text: 'A cup of tea' },
});
```

Many sites show a picture next to a link. This one stands for every page. `from` is a PNG, JPEG, GIF or WebP file, as seen from the settings file, and `text` says what is on it, also [for each language](#languages). 1200 × 630 pixels fit most sites. `press` does not draw such pictures. It needs `site`.

## `theme`

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ theme: './theme.css' });
```

```css theme.css
@theme {
  --color-primary: #7c2d92;
  --radius-control: 6px;
}
@theme dark {
  --color-primary: #d9a3e8;
  --color-on-primary: #000;
}
@theme (prefers-color-scheme: dark) {
  --color-primary: #d9a3e8;
  --color-on-primary: #000;
}
```

The first block is for light and for all that is the same in both. The second is for readers who choose dark, the third for those whose device is dark. Paper always gets the light values. The names are those of `@brishstack/ui`, and a theme made with its `createTheme()` works as it is. It can hold rules of your own too.

### Fonts and other files

```css theme.css
@import "./colours.css";

@font-face {
  font-family: "Tea Sans";
  src: url("./fonts/tea-sans.woff2") format("woff2");
  font-display: swap;
}
@theme {
  --font-sans: "Tea Sans", sans-serif;
}
```

A font or picture in `url()` is copied to the site, as seen from the CSS file that names it. An imported CSS file is put in the place of its `@import`. A file that is missing stops the build. A name with a space or a bracket stands in quotes. Only files in `url()` are copied, so write it in `image-set()` too. An `@import` cannot have a condition, such as `print`: write an `@media` in the imported file. Addresses with `https:` are left as they are.

### A header that stays

Does your own header stay at the top while the reader scrolls? Say how high it is. The lists at both sides then stay below it, and so does a heading that a link leads to:

```css theme.css
:root {
  --press-top: 60px;
}
```

## `codeTheme`

The colours of code, as two themes of VS Code: one for light and one for dark, as seen from the settings file.

```ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ codeTheme: { light: './day.json', dark: './night.json' } });
```

```json day.json
{
  "colors": { "editor.foreground": "#090909" },
  "tokenColors": [
    { "scope": ["comment"], "settings": { "foreground": "#636d77", "fontStyle": "italic" } },
    { "scope": ["string"], "settings": { "foreground": "#126e50" } }
  ]
}
```

Only the colours of words are used: the ground is that of your [theme](#theme), and so are words without a colour. Check that the colours can be read there. The files must be plain JSON, without comments, and cannot `include` another.

## `parts`

The page is made of these parts:

| Part | Is |
| --- | --- |
| `Layout` | the whole page, with the others in it |
| `Header` | the line at the top, with the next three in it |
| `SearchButton` | opens the [search](writing.md#search). Its box is in `Layout` |
| `Languages` | the list of [languages](#languages) |
| `ThemeButton` | light, dark, or as the device |
| `Side` | the list of guides |
| `OnThisPage` | the list of headings |
| `Pager` | the guide before and the one after |
| `Home` | a [first page](writing.md#the-first-page) |
| `Missing` | the page for an address that is not there |
| `Footer` | what stands below all else. It is empty until you write one |

Put your own function in place of any of them. A part is written with `html` of `@brishstack/web`, so install that too:

```sh
npm install --save-dev @brishstack/web
```

This one adds a footer:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';
import { html } from '@brishstack/web/html';

export default defineConfig({
  parts: {
    Footer: () => html`
      <footer class="border-t border-line p-6 text-center text-quiet">Made with care, and a lot of tea.</footer>
    `,
  },
});
```

A part gets everything about the page, such as `view.title`, `view.language` and `view.texts`. It runs for each page while the site is built, never in the browser, so a click handler in it does nothing. Give `null` to draw nothing. The parts of the theme come from `@brishstack/press/theme`, so yours can draw one of them and add to it: `${Header(view)}`. In a `Header` of your own, `view.parts` has the buttons. Classes of `@brishstack/css` work in it. `bspress dev` does not watch a file that a part reads by itself.
