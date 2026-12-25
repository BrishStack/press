import { relative, resolve } from 'node:path';
import { decode, toAddress } from '../address.js';
import { readConfig, type Settings } from '../config/index.js';
import { fail, type Problem } from '../fail.js';
import { createColours } from '../markdown/colours.js';
import { render, type Target } from '../markdown/index.js';
import { findPages, type Page } from '../pages/find.js';
import { type Answer, createLinks } from '../pages/links.js';
import { drawMissing, drawMoved, drawPage, drawStyle, STYLE } from './document.js';
import { type Files, openOutput, writeFiles } from './write.js';

/** The file of an address: `/a%20b/` → `a b/index.html`. */
const toFile = (path: string) => `${decode(path.slice(1))}index.html`;

/** Small pages at the old addresses. */
function addMoved(settings: Settings, pages: Page[], address: (href: string) => Answer, files: Files): Problem[] {
  const problems: Problem[] = [];
  const taken = new Map(pages.map(({ path, file }) => [path.toLowerCase(), file]));
  const seen = new Set<string>();
  for (const [old, to] of Object.entries(settings.moved)) {
    const problem = (message: string) => problems.push({ file: settings.file!, message: `"moved.${old}": ${message}` });
    const path = toAddress(decode(old));
    const key = path.toLowerCase();
    const guide = taken.get(key);
    const target: Answer = to.startsWith('/') ? address(to) : { href: new URL(to).href };
    if (guide) problem(`${relative(settings.folder, guide)} is at that address`);
    else if (seen.has(key)) problem('this address is there twice');
    else if (target.problem) problem(target.problem);
    seen.add(key);
    const page = pages.find((each) => each.path === toAddress(decode(to.replace(/[?#].*$/s, ''))));
    const { title, language } = page && to.startsWith('/') ? page : { title: to, language: 'en' };
    files.set(toFile(path), { text: drawMoved(target.href ?? '', title, language) });
  }
  return problems;
}

/** Tells all problems at once, each with its place. */
function stopOn(problems: Problem[]): void {
  if (!problems.length) return;
  const lines = problems.map(({ file, line, message }) => `\n  ${file}${line ? `:${line}` : ''} ${message}`);
  fail(`${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}${lines.join('')}`);
}

/** Builds the site of a folder. Nothing is written when there is a problem. */
export async function build(folder: string, out = 'dist'): Promise<{ pages: number }> {
  const settings = await readConfig(folder);
  const output = openOutput(settings, resolve(folder, out));
  const { pages, problems } = findPages(settings, output.folder);
  if (!pages.length)
    fail(`there is no guide in ${settings.sources.map(({ from }) => relative(folder, from) || '.').join(', ')}`);
  const { link, picture, address, pictures } = createLinks(settings, pages, output.folder);
  const colours = await createColours();
  const files: Files = new Map();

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
    const { html } = await render(page.text, { colours, link: ask(link), picture: ask(picture), problem });
    files.set(toFile(page.path), { text: drawPage(settings, page, html) });
  }
  problems.push(...addMoved(settings, pages, address, files));
  stopOn(problems);

  files.set('404.html', { text: drawMissing(settings, files.has('index.html')) });
  files.set(STYLE, { text: drawStyle(colours.css()) });
  for (const [path, file] of pictures) files.set(decode(path.slice(1)), { copy: file });
  writeFiles(output, files);
  return { pages: pages.length };
}
