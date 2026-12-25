import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { escapeHtml } from '@brishstack/web/server';
import { decode, toAddress } from '../address.js';
import { readConfig, type Settings } from '../config/index.js';
import { fail, type Problem } from '../fail.js';
import { createColours } from '../markdown/colours.js';
import { render, type Target } from '../markdown/index.js';
import { findPages, type Page } from '../pages/find.js';
import { type Answer, createLinks } from '../pages/links.js';
import { createSite, firstPages } from '../pages/site.js';
import { textsFor } from '../theme/texts.js';
import type { View } from '../theme/view.js';
import { drawBody, drawMoved, drawPage, SCRIPT, START_HASH, STYLE } from './document.js';
import { drawScript } from './script.js';
import { drawStyle, findClasses } from './style.js';
import { type Files, openOutput, writeFiles } from './write.js';

/** The file of an address: `/a%20b/` → `a b/index.html`. */
const toFile = (path: string) => `${decode(path.slice(1))}index.html`;

/** Small pages at the old addresses. */
function addMoved(settings: Settings, pages: Page[], address: (href: string) => Answer, files: Files): Problem[] {
  const problems: Problem[] = [];
  const taken = new Map([
    ...[...firstPages(settings, pages)].map(
      ([path, { name }]) => [path.toLowerCase(), `the first page of ${name}`] as const,
    ),
    ...pages.map(({ path, file }) => [path.toLowerCase(), relative(settings.folder, file)] as const),
  ]);
  const seen = new Set<string>();
  for (const [old, to] of Object.entries(settings.moved)) {
    const problem = (message: string) => problems.push({ file: settings.file!, message: `"moved.${old}": ${message}` });
    const path = toAddress(decode(old));
    const key = path.toLowerCase();
    const there = taken.get(key);
    const target: Answer = to.startsWith('/') ? address(to) : { href: new URL(to).href };
    if (there) problem(`${there} is at that address`);
    else if (seen.has(key)) problem('this address is there twice');
    else if (target.problem) problem(target.problem);
    seen.add(key);
    const page = pages.find((each) => each.path === toAddress(decode(to.replace(/[?#].*$/s, ''))));
    const { title, language } =
      page && to.startsWith('/') ? page : { title: to, language: settings.languages[0]!.code };
    const texts = settings.languages.find(({ code }) => code === language)?.texts ?? textsFor(language);
    files.set(toFile(path), { text: drawMoved(target.href ?? '', title, language, texts) });
  }
  return problems;
}

/** Links at the top to pages that are not there. */
function checkNav({ nav, file }: Settings, address: (href: string) => Answer): Problem[] {
  return nav.flatMap(({ to }, at) => {
    const { problem } = to.startsWith('/') ? address(to) : {};
    return problem ? [{ file: file!, message: `"nav[${at}].to": ${problem}` }] : [];
  });
}

/** Tells all problems at once, each with its place. */
function stopOn(problems: Problem[]): void {
  if (!problems.length) return;
  const lines = problems.map(({ file, line, message }) => `\n  ${file}${line ? `:${line}` : ''} ${message}`);
  fail(`${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}${lines.join('')}`);
}

export interface Built {
  pages: number;
  /** What a Content Security Policy needs for the one script that stands in every page: `'sha256-…'`. */
  scriptHash: string;
}

/** Builds the site of a folder. Nothing is written when there is a problem. */
export async function build(folder: string, out = 'dist'): Promise<Built> {
  const settings = await readConfig(folder);
  const output = openOutput(settings, resolve(folder, out));
  const { pages, problems } = findPages(settings, output.folder);
  if (!pages.length)
    fail(`there is no guide in ${settings.sources.map(({ from }) => relative(folder, from) || '.').join(', ')}`);
  const { link, picture, address, pictures } = createLinks(settings, pages, output.folder);
  const colours = await createColours();
  const files: Files = new Map();
  const site = createSite(settings, pages);
  const classes = new Set<string>();
  const add = (path: string, view: View) => {
    const body = drawBody(view);
    // Only the classes of the theme: those in a guide have rules of their own.
    findClasses(body.replace(view.html, ''), classes);
    files.set(path, { text: drawPage(view, settings.base, body) });
  };

  for (const page of pages) {
    const file = relative(folder, page.file);
    const problem = (line: number, message: string) => problems.push({ file, line, message });
    const ask =
      (find: typeof link) =>
      (href: string, line: number): Target => {
        const { problem: message, ...target } = find(page, href);
        if (message) problem(line, message);
        return target;
      };
    const { texts } = settings.languages.find(({ code }) => code === page.language)!;
    const { html } = await render(page.text, { colours, texts, link: ask(link), picture: ask(picture), problem });
    // A page always has a first heading.
    const heading = page.headings.some(({ level }) => level === 1) ? '' : `<h1>${escapeHtml(page.title)}</h1>\n`;
    add(toFile(page.path), site.guide(page, heading + html));
  }
  problems.push(...addMoved(settings, pages, address, files), ...checkNav(settings, address));
  for (const [path, view] of site.homes()) add(toFile(path), view);
  add('404.html', site.missing());
  const theme = settings.theme && {
    name: relative(folder, settings.theme),
    text: readFileSync(settings.theme, 'utf8'),
  };
  const style = drawStyle(classes, colours.css(), theme || undefined);
  problems.push(...style.problems);
  stopOn(problems);

  files.set(STYLE, { text: style.css });
  files.set(SCRIPT, { text: await drawScript() });
  for (const [path, file] of pictures) files.set(decode(path.slice(1)), { copy: file });
  writeFiles(output, files);
  return { pages: pages.length, scriptHash: START_HASH };
}
