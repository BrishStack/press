# Search

Every site has it, with nothing to set up. Press `/` on this page and try it.

It runs in the browser of the reader. There is no server, no account and no key, and what someone types is sent to nobody.

## Use it

| Press | Does |
| --- | --- |
| `/`, `Ctrl+K` or `Cmd+K` | opens the search on any page |
| `↑` `↓` | choose a result |
| `Enter` | opens it |
| `Ctrl+Enter`, `Cmd+Enter` | opens it in a new tab |
| `Esc` | closes the search |

The button at the top opens it too, also on a phone.

In a long side list, `F` goes to its field.

Someone who speaks to the computer can press a single key by accident. So a reader can turn `/` and `F` off, with the choice at the bottom of the search box. The browser remembers it, and `Ctrl+K` goes on working. On a phone the choice is not shown.

## Write so that people find it

A result is a section: the text from one heading to the next. So the headings do most of the work.

| Do | Why |
| --- | --- |
| Give each question a heading of its own | the reader lands on the answer, not at the top of a long page |
| Use the word that people look for: "Keep the tea warm", not "Temperature" | a word in the title counts most, then one in a heading |
| Name other words for it once in the text: "the pot, or kettle" | words are matched as they are written |
| Write names in code: `createPot` | names in code blocks are found too, but count least |

## What it finds

- **All the words must be in one section,** in its heading or in the title of the guide.
- **A whole question works as well.** When no section has every word, those with at least half of them show, and a line above says so. Short words such as "how" and "the" do not count then.
- **The last word may be unfinished:** "wat" finds "water". Capitals and accents make no difference.
- **It does not guess.** When a guide only says "dialog", neither "dialogs" nor "dialgo" finds it. Fewer letters find more.
- **In Bangla,** a letter such as ড় is found in either way of typing it.

## In several languages

Readers search in the language of the page. Guides that are [not translated](languages.md#translate-one-guide-after-another) into it are found in their own words.

## Change its words

`texts` holds what the box says, for each language:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({
  languages: {
    en: {
      name: 'English',
      texts: { search: 'Search the tea book', noResults: 'Nothing here. Try fewer words.' },
    },
  },
});
```

The button is a [part](look.md#4-your-own-header), `SearchButton`. Its look follows your [theme](look.md).

## How large may the site be?

It is made for up to 1,000 pages in each language. The list of all words loads when a reader first opens the search, and not before. A page without a search loads nothing of it.

For a much larger site, take a search with a server. Put its button in a `SearchButton` of your own.
