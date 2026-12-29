# Writing guides

Write Markdown as for GitHub. Nothing here needs a special tag, and all of it looks right on GitHub too.

## Title and description

The title of a page is its `# heading`, and the description its first paragraph. Search engines show both. To say something else, write it at the top:

````md
---
title: Hot water
description: How hot the water must be.
---
````

Each stands on one line. Other names in there are left alone. A guide without a heading is named after its file.

## The first page

```md docs/index.md
---
home: true
---

# Make good tea every time

Small guides that fit together. Pick the job.

[Start with water](start/water.md)

- [Heat the water](start/water.md) `water`
- [Choose a cup](start/cups.md) `cups`
```

`home: true` draws a guide as the first page of a site: a large title, no side list, and a row for each line of a list. It works for any guide.

Above the first `##`, a paragraph with nothing but links becomes buttons. The first is the main one:

```md
[Start with water](start/water.md) [Choose a cup](start/cups.md)
```

Each `##` heading starts a section of its own. Its text stands on one side, and code, pictures and live examples on the other. On a narrow screen they stand below each other. A paragraph of links in a section stays links, in bold.

## Links

Link to the file, as you would on GitHub:

```md
[Cups](./cups.md)
[Small cups](../start/cups.md#small-cups)
[This page](#links)
```

On the site they lead to the page. This also works between [sources](settings.md#sources). The part after `#` is the heading in small letters, with `-` for spaces, as GitHub makes it. A second heading of the same name gets `-1`.

A link to a file that is no guide leads to the repository, when the source has [`edit`](settings.md#sources).

A guide in another repository can be linked to by its whole address on GitHub. When it is on the site too, the link [leads to its page](settings.md#sources).

A link that starts with `/` is an address of the site, such as `/start/cups`. GitHub does not know these.

A whole address in a text, such as https://example.com, becomes a link by itself.

Links may start with `https:`, `http:`, `mailto:` or `tel:`. Others, such as `javascript:`, stop the build.

## Pictures

```md
![A green leaf](./leaf.png)
```

Keep the picture next to the guide, or elsewhere in the folder of its source. A symbolic link that leads out of that folder stops the build, and so does a name with other capitals than the file has. The picture is copied to the site, and the page keeps its place free while it loads. PNG, JPEG, GIF, WebP, AVIF and SVG work.

## Notes

```md
> [!NOTE]
> Tea is hot.
```

There are `NOTE`, `TIP`, `IMPORTANT`, `WARNING` and `CAUTION`.

> [!NOTE]
> As on GitHub, a note does not work in a list or in another quote.

## Tables, tasks and footnotes

```md
| Tea | Minutes |
| --- | --: |
| Green | 2 |

- [x] Water
- [ ] Leaves

Not too hot.[^1]

[^1]: 80 °C is right for green tea.
```

Footnotes stand at the end of the page, in the order of their use. Capitals in their names make no difference.

## Code

The first word after the three signs is the language. It gives the code its colours, for light and dark, and its name stands above the code. An unknown language is shown plain.

Every block has a button that copies it, without the lines marked as removed.

More words may follow. GitHub does not show them.

| Word | Does |
| --- | --- |
| `src/tea.ts` | shows the name of the file in place of the language |
| `mark=2,4-5` | marks lines |
| `add=3` | shows lines as added |
| `remove=4` | shows lines as removed |
| `tab=npm` | names the tab of this block |
| `live` | [runs the block](#live-examples) above its code |
| `live=only` | [runs it](#without-its-code) and does not show the code |
| `from=tea.tsx` | [says which file](#from-a-file) the block is a part of |
| `check=no` | leaves the block out of [the check](#checking-the-examples) |

A value with spaces stands in quotes: `tab="Yarn 4"`.

This block

````md
```ts src/tea.ts mark=1 remove=2 add=3
export const tea = {
  minutes: 5,
  minutes: 3,
};
```
````

becomes

```ts src/tea.ts mark=1 remove=2 add=3
export const tea = {
  minutes: 5,
  minutes: 3,
};
```

### Tabs

Code blocks with a `tab` that stand one after another belong together:

````md
```sh tab=npm
npm install tea
```

```sh tab=pnpm
pnpm add tea
```
````

The page shows one at a time. The arrow keys move between the names. The choice of the reader is remembered: whoever takes `pnpm` once sees it in all such blocks, on every page. Without JavaScript, and on paper, all are shown, each with its name.

## Live examples

Put `live` after `tsx`, `ts`, `jsx` or `js`, and the page shows what the block exports, above its code:

````md
```tsx live
import { Button } from '@brishstack/ui/button';

export default () => <Button variant="primary">Pour</Button>;
```
````

```tsx live
import { Button } from '@brishstack/ui/button';

export default () => <Button variant="primary">Pour</Button>;
```

The block is a module, written as in your app: with all its imports, and a component as its default export. Install the packages it uses next to your settings. It can use the classes of `@brishstack/css`, and follows light and dark. The styles of the guide around it do not reach into it.

It starts when the reader comes near it. Its place is 206 pixels high before that. When the example is higher, say so, and nothing on the page moves: `live height=320`. An example stands in the middle. Give it the class `w-full` when it needs the whole width.

An example that fails says so in its own box, and the rest of the page goes on. Without JavaScript the reader sees the code alone. Pages without an example load nothing more.

### Several files

An example can import files next to the guide, such as `./tea.ts`, `./tea.css` or a picture. Those of the source and of the folder with the settings may be used, and no others. An example cannot start a worker, unless that is inside a package.

CSS that an example imports is for the whole page, and for every other page with an example. So give its classes names of their own.

It can also import another script of the same guide that has a file name. This block is there as `./word.js`:

````md
```ts word.ts
export const word = 'cups';
```
````

An example with a file name of its own sees the others from there: `src/tray.tsx` finds `src/word.ts` as `./word.js`. One without a name finds the block whose path ends so. Blocks of CSS and the like cannot be imported.

### From a file

An example can be a part of a real file, so that the two are never different. Name the file as seen from the guide:

````md
```tsx live from=examples/roast.tsx
<Select.Trigger aria-label="Roast" />
```
````

What runs, and what is checked, is the whole file. The block shows the lines that matter. They must stand in the file as they are, one after another. When someone changes the file and not the guide, the build stops and names the block.

### Without its code

`live=only` shows the example and not its code, such as on a first page. With `from`, the block can be empty:

````md
```tsx live=only from=examples/roast.tsx
```
````

The code is then nowhere on the site: not in the search, and not in the [plain text](#as-plain-text). On GitHub the reader sees what stands in the block.

### In a frame

`live=frame` gives an example a page of its own inside the page. Use it for one that needs the whole window, such as a page layout, or that looks different on a phone. It takes `height` too.

Above it, the reader chooses a device: a phone (390 pixels wide), a tablet (768) or a laptop (1024). Classes such as `md:` count as they would there. Where the guide is narrower, the page is made smaller. It begins with the widest one that is still easy to read.

## Checking the examples

```sh
npm install --save-dev typescript
npx bspress check
```

This looks at every block in `ts`, `tsx`, `js` and `jsx`, also those that are not live, with your own TypeScript, 5 or newer. It tells every mistake with its line in the guide:

```text
@brishstack/press: 2 problems
  docs/button.md:6 Cannot find name 'save'.
  docs/water.md:4 Type 'string' is not assignable to type 'number'.
```

It also finds all that a build does, headings that skip a level, a second first heading, and pictures without a description.

Blocks in `js` and `jsx` are checked less strictly.

### Names that are not explained

Short examples often use a name such as `save` without saying what it is. Declare those once, in a file `examples.ts` at the top of the folder of the source:

```ts examples.ts
declare const save: () => void;
declare const teas: { name: string; minutes: number }[];
```

When that file imports something, put the names in `declare global`:

```ts examples.ts
import type { Renderable } from '@brishstack/js';

declare global {
  const show: (what: Renderable) => void;
}
```

A file that an example imports, but that you leave to the reader, is declared with `*/` in place of `./`:

```ts examples.ts check=no
declare module '*/teapot.js' {
  export const pour: () => void;
}
```

An example can then import `./teapot.js` or `../teapot.js`. From another folder, such as `./pots/teapot.js`, it is a mistake, unless that file is there. For that one, declare `*/pots/teapot.js`.

This is for the check only. A live example runs in the browser, so it needs the real thing.

A block that is wrong on purpose, or for another tool, gets `check=no`.

### Before a build

```sh
npx bspress build --check
```

This checks first, and builds only when nothing is wrong. Under each live example the page then says what it was checked with, such as "Checked with ui 0.1.0". Without `--check` it never says so, and neither does a block with `check=no`, or one that imports such a block.

## Search

Every guide can be searched, with nothing to set up. Readers press `/`, `Ctrl+K` or `Cmd+K`, or the button at the top, and type. The arrow keys choose a result, `Enter` opens it, and `Ctrl+Enter` or `Cmd+Enter` opens it in a new tab.

A result is a section: the text from one heading to the next. So short sections with clear headings are found best. All the words must be in the section, its heading or the title of the guide. When no section has them all, as with a whole question, the search shows those with at least half of the words, and a line above them says so. Short words such as "how" and "the" do not count then. A word in a title counts most, then one in a heading. The last word may be unfinished, and capitals and accents make no difference. In Bangla, a letter such as ড় is found in either way of typing it.

Words are matched as they are written: when a guide only says "dialog", neither the plural "dialogs" nor a typo such as "dialgo" finds it. Fewer letters find more.

Of code blocks, only the names in them are searched, such as `createRouter`, `aria-label` or `on:click`, and these count least.

Readers search the guides in the language of the page, and those that are [not translated](settings.md#guides-that-are-not-translated) into it, in their own words. The search loads when it is first opened, runs in the browser, and sends nothing anywhere. It is made for up to 1,000 pages in each language.

## On other sites

A link to a page shows its title and description on sites and in apps that ask for them. A picture comes from [the settings](settings.md#picture).

## As plain text

Each guide is also there as Markdown, for people and tools that want only the text: that of `/start/water/` is `/start/water/index.md`. A guide that is [not translated](settings.md#guides-that-are-not-translated) has only the one of the original, and a first page that `press` makes has none. Its links lead to the texts of the other guides. It has only what the page shows: none of your comments, and nothing from the top of the file but the title.

The button "Copy page" copies this text.

`/llms.txt` lists all guides with their titles and descriptions, as [llmstxt.org](https://llmstxt.org) proposes.

## HTML

HTML in a guide is shown as text. Comments, `<!-- like this -->`, are left out, but not in code.
