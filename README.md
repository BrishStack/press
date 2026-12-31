# @brishstack/press

Turns Markdown guides into a fast site of plain HTML pages.

## Status

The first release is `0.1.0`. Until `1.0.0`, a minor release may change the API. It has reading guides from one or more folders, checking the links between them and the examples in them, examples that run on the page, `bspress dev`, which shows the site while you write, and `bspress build`, which writes every page as plain HTML, with its look, and a search.

## A first look

```sh
npm install --save-dev @brishstack/press vite
npx bspress init
npx bspress dev
```

`init` writes a small site to start from. With guides in `docs` you do not need it. `dev` shows each guide as soon as you save it, and `npx bspress build` puts the site in `dist`. The guides need no change: they read the same on GitHub.

- Notes, tables, task lists, footnotes, and code with colours for light and dark, file names, marked lines and tabs.
- Links between guides are checked, with their `#sections`, also between folders of several repositories. A broken one stops the build, with its file and line. Guides that are not for readers can be left out.
- Live examples: write `live` after the language of a code block, and it runs above its code. Nothing is loaded before the reader comes near it.
- `bspress check` looks at every example with TypeScript, and at links, pictures and headings, and tells each mistake with its line.
- Several languages, right to left too. A guide that is not translated yet shows the original, and says so.
- Made to be found and shared: a sitemap, the same page in other languages for search engines, titles and a picture for other sites, and each page as plain Markdown, with an `llms.txt`.
- A black and white theme, light and dark. Change its values in a CSS file, or put your own parts in place of ours.
- Search in the browser, with `/` or the button at the top. It finds the section, in the language of the page, and Bangla in either way of typing a letter such as ড়. Nothing that is typed is sent anywhere.
- The words of the theme in English and Bangla, and in any other language you add.
- Pages that can be read without JavaScript. With it, about 3 kB adds copy buttons, tabs, light and dark, and the search, which loads the rest when it is first opened. A page with one live `Button` loads about 38 kB of scripts.

## Guides

- [Getting started](docs/getting-started.md)
- [Writing guides](docs/writing.md)
- [Your own look](docs/look.md)
- [Languages](docs/languages.md)
- [Search](docs/search.md)
- [Settings](docs/settings.md)

## Help and versions

- [Help and feedback](https://github.com/BrishStack/.github/blob/main/SUPPORT.md): tell us how it went, also when nothing broke
- [Versions](https://github.com/BrishStack/.github/blob/main/VERSIONING.md), [compatibility](https://github.com/BrishStack/.github/blob/main/COMPATIBILITY.md) and the [roadmap](https://github.com/BrishStack/.github/blob/main/ROADMAP.md)
- [Security](https://github.com/BrishStack/.github/blob/main/SECURITY.md): report a problem in private
- [Contributing](https://github.com/BrishStack/.github/blob/main/CONTRIBUTING.md) and [who decides](https://github.com/BrishStack/.github/blob/main/GOVERNANCE.md)

## Licence

[MIT](LICENSE)
