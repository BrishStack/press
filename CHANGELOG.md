# @brishstack/press

## 0.1.3

### Patch Changes

- b3f6dbc: After an update of a site, browsers load its new style and scripts at once. Before, one could show a new page with the style it had kept from the old one.

## 0.1.2

### Patch Changes

- 038543f: A shorter README, with the guides at https://press.brishstack.com.

## 0.1.1

### Patch Changes

- `bspress dev` keeps the scroll place of a page whose address has a section, also in Safari. Built and tested with BrishStack's packages from npm.

## 0.1.0

### Minor Changes

- 0584c8e: First release: `bspress build` turns folders of Markdown guides into a site of plain HTML pages. Guides stay as they are on GitHub, with notes, tables, task lists, footnotes, and code with colours, marked lines and tabs. Links between guides are checked, also between folders that come from several repositories, and their addresses on GitHub lead to the page. Guides that are only for people who change a project can be left out. The pages have a black and white theme, light and dark, whose values, texts and parts can be changed. A theme can bring its own fonts, and a site its own icon, footer and a notice above every page. A guide that is not translated yet shows the original, and says so. A long list of guides says how many each group has, and has a field to find one, on a phone the pages and the sections are two menus in one line that stays, and a guide can tell when it was last changed. Search engines get a sitemap and the same page in other languages, other sites a title and a picture, and each page is there as Markdown too, with an `llms.txt`. Readers can search all guides in their language, in the browser and by keyboard, also with a whole question. `bspress dev` shows a changed guide at once, at the same place, and a mistake on the page itself. `bspress preview` shows the built site, and `bspress init` makes a small one to start from. A code block with `live` runs above its code, when the reader comes near it. `bspress check` looks at every example with TypeScript, and at links, pictures and headings, and tells each mistake with its line.
