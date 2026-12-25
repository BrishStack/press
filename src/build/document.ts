import markdownIt from 'markdown-it';
import type { Settings } from '../config/index.js';
import type { Page } from '../pages/find.js';

const { escapeHtml } = markdownIt().utils;
const RIGHT_TO_LEFT = ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr'];

/** The one stylesheet, from the base of the site. */
export const STYLE = 'assets/press.css';
/** What the HTML of a guide needs to be read; `colours` are the rules for code. */
export const drawStyle = (colours: string) =>
  `:root{color-scheme:light dark}\n.align-left{text-align:left}\n.align-center{text-align:center}\n.align-right{text-align:right}\n${colours}\n`;

interface Parts {
  language: string;
  title: string;
  head: string[];
  main: string;
}

function draw({ language, title, head, main }: Parts): string {
  const direction = RIGHT_TO_LEFT.includes(new Intl.Locale(language).maximize().script ?? '') ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${escapeHtml(language)}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${head.map((line) => `${line}\n`).join('')}</head>
<body>
<main>
${main}</main>
</body>
</html>
`;
}

const style = ({ base }: Settings) => `<link rel="stylesheet" href="${escapeHtml(base + STYLE)}">`;

/** The page of a guide. `html` is what `render` made of it. */
export function drawPage(settings: Settings, page: Page, html: string): string {
  const { title, description, language, headings } = page;
  return draw({
    language,
    title: settings.title && settings.title !== title ? `${title} · ${settings.title}` : title,
    head: [...(description ? [`<meta name="description" content="${escapeHtml(description)}">`] : []), style(settings)],
    main: (headings.some(({ level }) => level === 1) ? '' : `<h1>${escapeHtml(title)}</h1>\n`) + html,
  });
}

/** What a server shows for an address that is not there. */
export function drawMissing(settings: Settings, hasHome: boolean): string {
  const home = hasHome ? `<p><a href="${escapeHtml(settings.base)}">To the first page</a></p>\n` : '';
  return draw({
    language: 'en',
    title: settings.title ? `Page not found · ${settings.title}` : 'Page not found',
    head: [style(settings)],
    main: `<h1>Page not found</h1>\n<p>There is no page at this address.</p>\n${home}`,
  });
}

/** Leads from an old address to the new one, also without a script. */
export function drawMoved(href: string, title: string, language: string): string {
  return draw({
    language,
    title,
    head: [`<meta http-equiv="refresh" content="0; url=${escapeHtml(href)}">`],
    main: `<p><a href="${escapeHtml(href)}">${escapeHtml(title)}</a></p>\n`,
  });
}
