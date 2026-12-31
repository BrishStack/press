<img src="https://raw.githubusercontent.com/BrishStack/press/main/logo/press-icon.svg" alt="" width="72" height="72">

# @brishstack/press

Turns a folder of Markdown into a fast documentation site of plain HTML pages.

[![npm version](https://img.shields.io/npm/v/@brishstack/press)](https://www.npmjs.com/package/@brishstack/press)
[![Checks](https://github.com/BrishStack/press/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BrishStack/press/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/@brishstack/press)](https://github.com/BrishStack/press/blob/main/LICENSE)

[Documentation](https://press.brishstack.com) · [Get started](https://press.brishstack.com/docs/getting-started) · [A sample site](https://press.brishstack.com/sample/)

- **Your guides stay as they are.** They read the same on GitHub.
- **Mistakes are found for you.** Broken links stop the build, and TypeScript checks the examples, each with its file and line.
- **Examples that run**, above their code. Nothing loads before the reader comes near.
- **Search in the browser.** Nothing that is typed is sent anywhere.
- **Several languages**, right-to-left too.
- **Light.** Pages can be read without JavaScript. With it, about 3 kB adds search, tabs, copy buttons and dark mode.
- **Easy to find and share:** a sitemap, pictures for links, and every page as Markdown, with an `llms.txt`.

## Install

```sh
npm install --save-dev @brishstack/press vite
```

## Use

```sh
npx bspress init    # a small site to start from; not needed when you have guides in docs/
npx bspress dev     # shows the site while you write
npx bspress build   # writes it to dist/
```

`npx bspress check` looks at links, headings, pictures and examples without building.

## Guides

- [Writing guides](https://press.brishstack.com/docs/writing), [your own look](https://press.brishstack.com/docs/look) and [settings](https://press.brishstack.com/docs/settings)
- [Languages](https://press.brishstack.com/docs/languages), [search](https://press.brishstack.com/docs/search) and [extensions](https://press.brishstack.com/docs/extensions)
- [Putting it online](https://press.brishstack.com/docs/online)
- [How it compares](https://press.brishstack.com/docs/compare) with VitePress and Docusaurus, and [what it does not do](https://press.brishstack.com/docs/limits)

## Status

Version `0.x`: the API can still change in a minor release, and the [changelog](https://github.com/BrishStack/press/blob/main/CHANGELOG.md) says how. Every change is tested in Chromium, Firefox and WebKit. See [versions](https://github.com/BrishStack/.github/blob/main/VERSIONING.md) and [compatibility](https://github.com/BrishStack/.github/blob/main/COMPATIBILITY.md).

## Help and contributing

- Questions, problems and ideas: [how to get help](https://github.com/BrishStack/.github/blob/main/SUPPORT.md)
- Security problems: [report them in private](https://github.com/BrishStack/.github/blob/main/SECURITY.md)
- Changes: [how to contribute](https://github.com/BrishStack/.github/blob/main/CONTRIBUTING.md)

## License

[MIT](https://github.com/BrishStack/press/blob/main/LICENSE)
