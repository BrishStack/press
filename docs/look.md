# Your own look

A new site is black and white, in light and dark. Change as much as you like, one step at a time.

## 1. Your colour

Make a file with the values, and name it in the settings:

```css theme.css
@theme {
  --color-primary: #7c2d92;
  --color-on-primary: #fff;
}
@theme dark {
  --color-primary: #d9a3e8;
  --color-on-primary: #000;
}
@theme (prefers-color-scheme: dark) {
  --color-primary: #d9a3e8;
  --color-on-primary: #000;
}
```

```ts press.config.ts
import { defineConfig } from '@brishstack/press';

export default defineConfig({ theme: './theme.css' });
```

The first block is for light. The other two are for dark: one for readers who choose it, one for those whose device is dark. Give both the same values.

You see your colour in the buttons of a first page, in the search, and in live examples. The rest stays black and white, so that the text comes first. For more of it, add rules of your own to the same file:

```css theme.css
/* The open page in the list, and the links in a guide. */
.side .row[aria-current],
.guide p a {
  color: var(--color-primary);
}
```

Would you rather try colours out? The [theme builder](https://ui.brishstack.com/builder/) shows them at once, and its CSS works here as it is.

## 2. Corners and letters

```css theme.css
@font-face {
  font-family: "Tea Sans";
  src: url("./fonts/tea-sans.woff2") format("woff2");
  font-display: swap;
}
@theme {
  --radius-control: 6px;
  --radius-panel: 10px;
  --font-sans: "Tea Sans", sans-serif;
}
```

The font is copied to your site, so nothing is loaded from others. [Fonts and other files](settings.md#fonts-and-other-files)

These are the values people change most:

| Value | Colours or shapes |
| --- | --- |
| `--color-primary`, `--color-on-primary` | filled buttons, and the text on them |
| `--color-canvas`, `--color-surface` | the page, and the boxes on it |
| `--color-ink`, `--color-quiet` | the text, and the less important text |
| `--color-line` | the lines between things |
| `--radius-control`, `--radius-panel` | the corners of buttons, and of boxes |
| `--font-sans`, `--font-mono` | the letters, and those of code |

The colours of code are two themes of VS Code: [`codeTheme`](settings.md#codetheme).

## 3. A footer

A page is made of parts, and each can be yours. They are written with `html`, so install that first:

```sh
npm install --save-dev @brishstack/web
```

```ts press.config.ts
import { defineConfig } from '@brishstack/press';
import { html } from '@brishstack/web/html';

export default defineConfig({
  parts: {
    Footer: () => html`
      <footer class="border-t border-line p-6 text-center text-quiet">Made with care, and a lot of tea.</footer>
    `,
  },
});
```

Classes of [css](https://css.brishstack.com) such as `p-6` and `text-quiet` work in it.

## 4. Your own header

A part gets everything about the page as `view`. `view.parts` has the ready pieces, so you only write what is new:

```ts press.config.ts
import { defineConfig } from '@brishstack/press';
import { html } from '@brishstack/web/html';

export default defineConfig({
  title: 'Tea',
  nav: [{ text: 'Shop', to: 'https://shop.example.com' }],
  parts: {
    Header: (view) => {
      const { SearchButton, Languages, ThemeButton } = view.parts;
      return html`<header class="flex flex-wrap items-center gap-4 border-b border-line px-6 py-3">
        <a href=${view.home} class="font-bold">${view.site}</a>
        <nav aria-label=${view.texts.main} class="flex gap-4">
          ${view.nav.map((link) => html`<a href=${link.href} aria-current=${link.current}>${link.text}</a>`)}
        </nav>
        <div class="ms-auto flex gap-2">${SearchButton(view)}${Languages(view)}${ThemeButton(view)}</div>
      </header>`;
    },
  },
});
```

- Does it stay at the top while the reader scrolls? [Say how high it is](settings.md#a-header-that-stays).
- Do you use [`notice`](settings.md#notice)? Your header must draw it: it is `view.notice`.
- A part runs while the site is built, and never in the browser. So a click handler in it does nothing. For that, use a [`script`](settings.md#script).

[All parts](settings.md#parts)

## 5. A first page

Put `home: true` at the top of `index.md`, and it becomes a front page with large sections and buttons. [The first page](writing.md#the-first-page)

For one that looks like no other, write the part `Home`.

## Before you are done

- Look at light and at dark, and print one page.
- Can the text be read on your colour? The theme builder tells you.
- Open the site on a phone, or make the window narrow.
