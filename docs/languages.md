# Languages

One site in several languages. You translate one guide after another, and the site works from the first one on.

## 1. Name the languages

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn' },
  },
});
```

The first one is the language your guides are in already. They stay where they are, and keep their addresses.

## 2. Translate a guide

Each other language has a folder, here `bn`. Give the translation the same name as the original:

| File | Address |
| --- | --- |
| `docs/water.md` | `/water/` |
| `docs/bn/water.md` | `/bn/water/` |
| `docs/forms/select.md` | `/forms/select/` |
| `docs/bn/forms/select.md` | `/bn/forms/select/` |

A list of the languages is now at the top of every page. It leads to the same guide in the other language, and to the same section when both have it.

With several [sources](settings.md#sources) the language still comes first: `/bn/cups/small/`.

## Translate one guide after another

You do not have to do them all at once. A guide without a translation is there all the same:

- It has an address in that language, and shows the original.
- A line at the top says that it is not translated yet.
- Links, the side list and the [search](search.md) lead to it.
- For search engines there is only the original.

Add the file later, and the translation takes that place. Nothing else has to change.

It does not work the other way. A guide that is only in a later language is shown in that one alone.

## Links between guides

Write a link as if everything was translated: in `docs/bn/index.md`, `water.md` leads to `/bn/water/`, translated or not. To lead to the original on purpose, write `../water.md`.

A link to a section needs the heading of the translation. The build tells you when it is not there.

## The words around the guides

"Next", "Copy" and "Search" come in English and Bangla. For another language, write them in `texts`. What you leave out stays English:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: {
    en: { name: 'English', texts: { onThisPage: 'In this guide' } },
    de: { name: 'Deutsch', from: 'de', texts: { next: 'Weiter', before: 'Zurück' } },
  },
});
```

Your editor lists all the names. Some have a place that is filled in:

| Name | Is |
| --- | --- |
| `untranslated` | the line above a guide that is not translated |
| `results`, `bestResults` | how many results there are. `:count` is their number, and `:shown` how many of them are shown |
| `someResults` | the line above results that have only some of the words |
| `checked` | the line under an example. `:packages` is the place of the packages |

Your own words in the settings can have a text for each language too:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
  nav: [{ text: { en: 'Forms', bn: 'ফর্ম' }, to: '/forms' }],
});
```

## From right to left

Arabic, Hebrew and the like run from right to left by themselves, with the lists on the other side. Code stays as it is. In a theme or a part of your own, write `ms-4` and `text-start`, not `ml-4` and `text-left`.

## When something is wrong

| You see | Do |
| --- | --- |
| Two files differ only in capitals, and the build stops | give `docs/Tea.md` and `docs/bn/tea.md` the same name |
| The list of languages leads to the first page | the guide is not in the other language, and is no original either |
| A word is still English | add it to `texts` |
