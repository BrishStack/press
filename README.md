# @brishstack/press

Turns Markdown guides into a fast site of plain HTML pages.

## Status

Under construction, and **not released**. Ready: reading guides from one or more folders, checking the links between them, and `bspress build`, which writes every page as plain HTML, with its look. Still to come: a server for writing, search, and examples that run on the page.

## A first look

Write `docs/index.md`, then:

```sh
npm install --save-dev @brishstack/press vite
npx bspress build
```

The site is in `dist`. The guides need no change: they read the same on GitHub.

- Notes, tables, task lists, footnotes, and code with colours for light and dark, file names, marked lines and tabs.
- Links between guides are checked, with their `#sections`, also between folders of several repositories. A broken one stops the build, with its file and line.
- Several languages, right to left too.
- A black and white theme, light and dark. Change its values in a CSS file, or put your own parts in place of ours.
- The words of the theme in English and Bangla, and in any other language you add.
- Pages that can be read without JavaScript. With it, less than 2 kB adds copy buttons, tabs, and light and dark.

## Guides

- [Getting started](docs/getting-started.md)
- [Writing guides](docs/writing.md)
- [Settings](docs/settings.md)

## Licence

[MIT](LICENSE)
