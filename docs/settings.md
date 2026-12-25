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
| `base` | the address the site is served under, such as `/docs` | `/` |
| `sources` | [the folders with guides](#sources) | `docs` at `/` |
| `side` | [the order of the pages](#side) | by name |
| `languages` | [the languages](#languages) | English |
| `moved` | [old addresses](#moved) | none |

## `sources`

| | |
| --- | --- |
| `from` | the folder, as seen from the settings file |
| `at` | the address its guides get |
| `edit` | where a guide is edited, with `:path` for the file |

With `edit`, a link from a guide to another file of its repository, such as `../README.md`, leads to that file on GitHub. The address needs `/edit/`, the branch, and `:path` at its end.

Two guides cannot have the same address. The build stops and names both.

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

The key is an address, and `pages` are the names of guides below it, without `.md`. `index` is the page of the folder itself. The names of the groups, and those of the languages below, show once the pages have their look. Guides you do not name come after the others, by name, and numbers count as numbers: `2-cups` comes before `10-water`.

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

With several sources, the language still comes first: `/bn/cups/small/`. Pages in Arabic, Hebrew and the like run from right to left.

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
