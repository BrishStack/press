# Getting started

`press` turns a folder of Markdown guides into a site of plain HTML pages. The guides stay as they are, and read the same on GitHub.

## Install

```sh tab=npm
npm install --save-dev @brishstack/press vite
```

```sh tab=pnpm
pnpm add --save-dev @brishstack/press vite
```

```sh tab=Bun
bun add --dev @brishstack/press vite
```

It needs Node 22 or newer. The packages that draw the pages come with it.

## The first page

Write `docs/index.md`:

```md
# Tea

How to make good tea.
```

Then build the site:

```sh
npx bspress build
```

The site is now in `dist`. Put that folder on any web server. No setting is needed on the server, since each page is an `index.html` in a folder of its own.

## Which page gets which address

| File | Address |
| --- | --- |
| `docs/index.md` or `docs/README.md` | `/` |
| `docs/water.md` | `/water/` |
| `docs/forms/index.md` or `docs/forms/README.md` | `/forms/` |
| `docs/forms/select.md` | `/forms/select/` |

Without an `index.md` or a `README.md`, the page at `/` is made for you: a list of your guides, or of [the sources](settings.md#sources) when there are several. To write it yourself, see [the first page](writing.md#the-first-page).

Hidden files, `node_modules` and links to other places on the disk are left out.

## When something is wrong

`bspress build` tells every problem with its file and line, and writes nothing:

```text
@brishstack/press: 2 problems
  docs/index.md:5 there is no "watr.md"
  docs/water.md:12 there is no section "#hot" in docs/index.md
```

It finds links to guides, sections, files and pictures that are not there, two guides with one address, and mistakes in the settings.

## The output folder

Another folder than `dist`:

```sh
npx bspress build --out site
```

The file `.bspress` in it lists what `press` made. The next build deletes and replaces only those files. What you put there yourself, such as a `CNAME`, stays. When a page needs the place of such a file, the build stops and names it, and changes nothing.

`press` does not take a folder with files in it that has no such list, or one that holds your guides. A folder with only `.git` in it is fine. Guides inside the output folder are not read.

The folder also gets a `404.html`. Many servers show it by themselves for an address that is not there.

## On the server

Every page can be read without JavaScript. One small script adds the button for light and dark, the copy buttons and the tabs.

If your server sends a Content Security Policy, allow the script of the site and the short one inside each page. The build prints what to write:

```text
For a Content Security Policy: script-src 'self' 'sha256-…'
```

Next: [writing guides](writing.md), and [the settings](settings.md).
