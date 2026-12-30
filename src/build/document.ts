import { createHash } from 'node:crypto';
import { createComponent } from '@brishstack/js';
import { escapeHtml, renderToString } from '@brishstack/web/server';
import { START } from '../browser/start.js';
import { type Texts, writingOf } from '../theme/texts.js';
import type { View } from '../theme/view.js';

const quoted = (text: string) => escapeHtml(text, true);

/** The stylesheet and the script of a page, from the base of the site. */
export const PLAIN = { style: 'assets/press.css', script: 'assets/press.js' };
/** Those of a page with live examples, which have all of the others in them. */
export const LIVE = { style: 'assets/live.css', script: 'assets/live.js' };

/**
 * Lets a browser that knows how fetch a page of the site as soon as someone points at a link to it. It only fetches: a
 * page never runs before it is opened. Whether it does so for a reader who saves data is up to the browser.
 */
const rules = (base: string) => {
  // In a pattern, these mean something.
  const pages = `${base.replace(/[()*]/g, '\\$&')}*`;
  return JSON.stringify({ prefetch: [{ where: { href_matches: pages }, eagerness: 'moderate' }] });
};

const hash = (script: string) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;
/** A Content Security Policy with all that the pages themselves need: files of the site, and two scripts in the page. */
export const policyFor = (base: string): string =>
  `default-src 'self'; script-src 'self' ${hash(START)} ${hash(rules(base))}`;

function draw(language: string, title: string, head: string[], body: string): string {
  const { direction, isLatin } = writingOf(language);
  return `<!doctype html>
<html lang="${quoted(language)}" dir="${direction}"${isLatin ? '' : ' data-spaced'}>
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

/** `search` is the file that a page searches with. */
const loads = (base: string, { style, script }: typeof PLAIN, search?: string) => [
  `<script>${START}</script>`,
  `<link rel="stylesheet" href="${quoted(base + style)}">`,
  `<script type="module" src="${quoted(base + script)}"${search ? ` data-search="${quoted(base + search)}"` : ''}></script>`,
];

/** Names the icon of the site. */
export const drawIcon = (href: string): string =>
  `<link rel="icon" href="${quoted(href)}" type="image/${href.endsWith('.svg') ? 'svg+xml' : 'png'}">`;

/** Loads the script of the site. */
export const drawOwn = (href: string): string => `<script type="module" src="${quoted(href)}"></script>`;

/** Loads the opt-in soft-navigation script. */
export const drawSoft = (href: string): string => `<script type="module" src="${quoted(href)}" data-soft-nav></script>`;

/** A whole page around its body. `head` is what it says to others. */
export function drawPage(
  { site, title, description, language }: View,
  base: string,
  body: string,
  isLive: boolean,
  search: string,
  head: string[],
) {
  return draw(
    language,
    site && site !== title ? `${title} · ${site}` : title,
    [
      ...(description ? [`<meta name="description" content="${quoted(description)}">`] : []),
      ...head,
      ...loads(base, isLive ? LIVE : PLAIN, search),
      `<script type="speculationrules">${rules(base)}</script>`,
    ],
    body,
  );
}

/** The page of an example that has one of its own. `src` is the address of its script, `code` what it is made of. */
export function drawFrame(
  src: string,
  code: string,
  { title, language }: { title: string; language: string },
  { example, failed }: Texts,
  base: string,
): string {
  // A page layout brings its own `<main>`, and a page has one.
  const tag = /<main[\s>]/.test(code) ? 'div' : 'main';
  return draw(
    language,
    `${example}: ${title}`,
    ['<meta name="robots" content="noindex">', ...loads(base, LIVE)],
    `<${tag} class="run" data-live="${quoted(src)}" data-failed="${quoted(failed)}"></${tag}>`,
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
