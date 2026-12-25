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

`home: true` draws a guide as the first page of a site: a large title, no side list, a button for a link that stands alone, and a row for each line of a list. It works for any guide.

## Links

Link to the file, as you would on GitHub:

```md
[Cups](./cups.md)
[Small cups](../start/cups.md#small-cups)
[This page](#links)
```

On the site they lead to the page. This also works between [sources](settings.md#sources). The part after `#` is the heading in small letters, with `-` for spaces, as GitHub makes it. A second heading of the same name gets `-1`.

A link to a file that is no guide leads to the repository, when the source has [`edit`](settings.md#sources).

A link that starts with `/` is an address of the site, such as `/start/cups`. GitHub does not know these.

A whole address in a text, such as https://example.com, becomes a link by itself.

Links may start with `https:`, `http:`, `mailto:` or `tel:`. Others, such as `javascript:`, stop the build.

## Pictures

```md
![A green leaf](./leaf.png)
```

Keep the picture next to the guide, or elsewhere in the folder of its source. A symbolic link that leads out of that folder stops the build. It is copied to the site, and the page keeps its place free while it loads. PNG, JPEG, GIF, WebP, AVIF and SVG work.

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

The page shows one at a time. The arrow keys move between the names. Without JavaScript, and on paper, all are shown, each with its name.

## HTML

HTML in a guide is shown as text. Comments, `<!-- like this -->`, are left out, but not in code.
