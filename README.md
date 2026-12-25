# @brishstack/press

Turns Markdown guides into a fast site of plain HTML pages.

## Status

Under construction, and **not released**. Ready: reading guides from one or more folders, checking the links between them and the examples in them, examples that run on the page, `bspress dev`, which shows the site while you write, and `bspress build`, which writes every page as plain HTML, with its look. Still to come: search.

## A first look

```sh
npm install --save-dev @brishstack/press vite
npx bspress init
npx bspress dev
```

`init` writes a small site to start from. With guides in `docs` you do not need it. `dev` shows each guide as soon as you save it, and `npx bspress build` puts the site in `dist`. The guides need no change: they read the same on GitHub.

- Notes, tables, task lists, footnotes, and code with colours for light and dark, file names, marked lines and tabs.
- Links between guides are checked, with their `#sections`, also between folders of several repositories. A broken one stops the build, with its file and line.
- Live examples: write `live` after the language of a code block, and it runs above its code. Nothing is loaded before the reader comes near it.
- `bspress check` looks at every example with TypeScript, and at links, pictures and headings, and tells each mistake with its line.
- Several languages, right to left too.
- A black and white theme, light and dark. Change its values in a CSS file, or put your own parts in place of ours.
- The words of the theme in English and Bangla, and in any other language you add.
- Pages that can be read without JavaScript. With it, less than 2 kB adds copy buttons, tabs, and light and dark. A page with one live `Button` loads about 38 kB of scripts.

## Guides

- [Getting started](docs/getting-started.md)
- [Writing guides](docs/writing.md)
- [Settings](docs/settings.md)

## Licence

[MIT](LICENSE)
