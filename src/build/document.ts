import { createHash } from 'node:crypto';
import { createComponent } from '@brishstack/js';
import { escapeHtml, renderToString } from '@brishstack/web/server';
import { START } from '../browser/start.js';
import type { Texts } from '../theme/texts.js';
import type { View } from '../theme/view.js';

const RIGHT_TO_LEFT = ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr'];
const quoted = (text: string) => escapeHtml(text, true);

/** The one stylesheet and the one script, from the base of the site. */
export const STYLE = 'assets/press.css';
export const SCRIPT = 'assets/press.js';

/** What a Content Security Policy needs to allow the script that stands in the page. */
export const START_HASH = `'sha256-${createHash('sha256').update(START).digest('base64')}'`;

function draw(language: string, title: string, head: string[], body: string): string {
  const script = new Intl.Locale(language).maximize().script ?? '';
  const direction = RIGHT_TO_LEFT.includes(script) ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${quoted(language)}" dir="${direction}"${script === 'Latn' ? ' data-latin' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${head.map((line) => `${line}\n`).join('')}</head>
<body>
${body}
</body>
</html>
`;
}

/** The marks by which a browser could take the page over, which it never does here. In a text there is no bare `<`. */
const MARKS = /(<[a-z][\w-]*) data-hk="\d+"| data-ht(?=>)|<!--.*?-->/g;

/** The markup of a page inside its body. */
export const drawBody = (view: View): string =>
  renderToString(() => createComponent(view.parts.Layout, view)).replace(MARKS, '$1');

/** A whole page around its body. */
export function drawPage({ site, title, description, language }: View, base: string, body: string): string {
  return draw(
    language,
    site && site !== title ? `${title} · ${site}` : title,
    [
      ...(description ? [`<meta name="description" content="${quoted(description)}">`] : []),
      `<script>${START}</script>`,
      `<link rel="stylesheet" href="${quoted(base + STYLE)}">`,
      `<script type="module" src="${quoted(base + SCRIPT)}"></script>`,
    ],
    body,
  );
}

/** Leads from an old address to the new one, also without a script. */
export function drawMoved(href: string, title: string, language: string, texts: Texts): string {
  return draw(
    language,
    title,
    ['<meta name="color-scheme" content="light dark">', `<meta http-equiv="refresh" content="0; url=${quoted(href)}">`],
    `<main>\n<h1>${escapeHtml(texts.moved)}</h1>\n<p><a href="${quoted(href)}">${escapeHtml(title)}</a></p>\n</main>`,
  );
}

/** Stands in place of every page of `bspress dev` while there is a problem. */
export function drawProblem(message: string): string {
  return draw(
    'en',
    'A problem',
    [
      '<meta name="color-scheme" content="light dark">',
      '<style>body{font:1rem/1.6 system-ui;margin:2rem 1.5rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>',
    ],
    `<main>\n<h1>The site cannot be shown</h1>\n<pre role="alert">${escapeHtml(message)}</pre>\n<p>This page comes back by itself when the file is right again.</p>\n</main>`,
  );
}
