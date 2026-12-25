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

## Start

In a folder without guides, let `press` write a small site to start from:

```sh
npx bspress init
```

It writes `press.config.ts`, `docs/index.md`, `docs/first-guide.md`, and a `package.json` when there is none. It never changes a file. When there is a `docs` or a settings file already, it says so and writes nothing.

With guides in `docs` you need no `init`, and no settings either.

## While you write

```sh
npx bspress dev
```

Open the address it prints. When you save a guide, the page shows it by itself, at the place you had scrolled to. This also works for new and deleted guides, pictures, the theme, and the settings with the files they import. Nothing is written to `dist`. `Ctrl+C` ends it.

A mistake shows on the page and in the terminal, with its file, and its line in a guide. Every page shows it, as a build would stop on it too. Put it right, and the page comes back.

The address is `http://localhost:5173/`. When that port is taken, the next free one is used. To choose one:

```sh
npx bspress dev --port 4000
```

Only your own computer can open the site. To see it on a phone in the same network, let others in:

```sh
npx bspress dev --host 0.0.0.0
```

The page cannot follow what you save when the name of a folder above `node_modules` has a `#`, `?` or `%` in it.

Only the pages, their pictures, the style and the scripts are sent, never another file of your disk.

## Build

```sh
npx bspress build
```

The site is now in `dist`. Put that folder on any web server. No setting is needed on the server, since each page is an `index.html` in a folder of its own.

To see that folder as a web server would show it:

```sh
npx bspress preview
```

It takes `--port` and `--host` as `dev` does, and starts at port 4173. A new build is there when you load the page again. Hidden files and symbolic links in the folder are not sent.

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

It finds links to guides, sections, files and pictures that are not there, two guides with one address, live examples that cannot run, and mistakes in the settings.

To check the types in your examples and the order of the headings too, without building:

```sh
npx bspress check
```

It ends with code 1 when something is wrong, so it can stop a pull request. It needs TypeScript, and writes nothing. More in [checking the examples](writing.md#checking-the-examples).

## The output folder

Another folder than `dist`:

```sh
npx bspress build --out site
npx bspress preview --out site
```

The file `.bspress` in it lists what `press` made. The next build deletes and replaces only those files. What you put there yourself, such as a `CNAME`, stays. When a page needs the place of such a file, the build stops and names it, and changes nothing.

`press` does not take a folder with files in it that has no such list, or one that holds your guides. A folder with only `.git` in it is fine. Guides inside the output folder are not read.

The folder also gets a `404.html`. Many servers show it by themselves for an address that is not there.

## On the server

Every page can be read without JavaScript. One small script adds the button for light and dark, the copy buttons, the tabs and [the search](writing.md#search). Pages with a [live example](writing.md#live-examples) load the scripts of their examples too, from your own server.

If your server sends a Content Security Policy, allow the script of the site and the short one inside each page. The build prints what to write:

```text
For a Content Security Policy: script-src 'self' 'sha256-…'
```

Guides with `live=frame` also need `frame-src 'self'`, and `frame-ancestors` must allow `'self'`, if you have those. The components in your examples may need more.

Next: [writing guides](writing.md), and [the settings](settings.md).
