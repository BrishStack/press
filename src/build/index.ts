import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { escapeHtml } from '@brishstack/web/server';
import { decode, realPath, toAddress } from '../address.js';
import { checkTypes, findTypeScript } from '../check/types.js';
import { readConfig, type Settings } from '../config/index.js';
import { fail, type Problem, withoutPaths } from '../fail.js';
import { type Bundle, bundle, idOf } from '../live/bundle.js';
import { type Example, findExamples, packagePlaces } from '../live/examples.js';
import { createColours } from '../markdown/colours.js';
import { render, type Shown } from '../markdown/index.js';
import { escapeText } from '../markdown/write.js';
import { findPages, type Page } from '../pages/find.js';
import { type Answer, createLinks } from '../pages/links.js';
import { createSite, firstPages } from '../pages/site.js';
import { makeIndex } from '../search/make.js';
import { type Texts, textsFor } from '../theme/texts.js';
import type { View } from '../theme/view.js';
import {
  drawBody,
  drawFrame,
  drawIcon,
  drawMoved,
  drawOwn,
  drawPage,
  drawSoft,
  LIVE,
  PLAIN,
  policyFor,
} from './document.js';
import { drawScript } from './script.js';
import { createShare } from './share.js';
import { drawStyle, findClasses } from './style.js';
import { readTheme } from './theme.js';
import { checkPaths, type Files, openOutput, writeFiles } from './write.js';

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
  const files = [...new Set(problems.map(({ file }) => file))];
  const inOrder = files.flatMap((name) =>
    problems.filter(({ file }) => file === name).sort((a, b) => (a.line ?? 0) - (b.line ?? 0)),
  );
  // Two examples may use the same file.
  const lines = new Set(inOrder.map(({ file, line, message }) => `\n  ${file}${line ? `:${line}` : ''} ${message}`));
  fail(`${lines.size} ${lines.size === 1 ? 'problem' : 'problems'}${[...lines].join('')}`);
}

/** What a guide became, and what it asked on the way. */
interface Drawn {
  text: string;
  texts: Texts;
  asked: { kind: 'link' | 'picture' | 'example'; about: string; answer: string }[];
  html: string;
  markdown: string;
}

export interface Site {
  pages: number;
  /** How many of them TypeScript looked at. */
  examples: number;
  files: Files;
}

/**
 * Gets ready to draw the site of these settings, as often as asked. A guide is read again each time, but its Markdown
 * is only drawn again when its text, or the answer to one of its links, is another one. The page around it is only drawn
 * again when something in it is. `out` is not read, and `onOutside` hears of the files outside the sources that guides
 * link to, and of those of the theme. `check` is for all that `bspress check` looks at, TypeScript included. An example may find a new file
 * in place of one that it had, so its script is only kept when the drawing is not told of any.
 */
export async function createDrawing(
  settings: Settings,
  out: string,
  { check = false, onOutside }: { check?: boolean; onOutside?: (file: string) => void } = {},
): Promise<(hasNew?: boolean) => Promise<Site>> {
  const { folder } = settings;
  // Keeps the colours of code that is gone, which no page uses: `build` draws only once.
  const colours = await createColours(settings.codeTheme);
  const before = new Map<string, Drawn>();
  /** The page around each guide, as it was last drawn. */
  const bodies = new Map<string, { key: string; body: string; classes: Set<string> }>();
  const typescript = check ? findTypeScript(packagePlaces(settings)) : undefined;

  const timeOf = (file: string) => statSync(file, { throwIfNoEntry: false })?.mtimeMs;
  let last: { key: string; made: Bundle } | undefined;
  /** The scripts of the live examples: those of the last time, when nothing in them can be different. */
  async function makeBundle(examples: Example[], known: Set<Example>): Promise<Bundle> {
    const texts = examples.map(({ page, line, info, text, own }) => [
      page.file,
      line,
      info.file,
      !!info.live,
      text,
      own,
    ]);
    const keyOf = (used: string[]) => JSON.stringify([texts, used.map(timeOf)]);
    if (last && last.key === keyOf(last.made.used)) return last.made;
    const start = Date.now();
    const made = await bundle(settings, examples, known);
    // One that was changed meanwhile may be in it as it was before.
    const isSure = !made.problems.length && made.used.every((file) => (timeOf(file) ?? start) < start);
    last = isSure ? { key: keyOf(made.used), made } : undefined;
    return made;
  }

  /** Checks the examples and makes the live ones ready to run. */
  async function runExamples(pages: Page[]) {
    const { examples, problems } = findExamples(settings, pages);
    const checked = typescript ? examples.filter(({ info }) => info.check) : [];
    const types = typescript && checked.length ? await checkTypes(settings, examples, typescript) : [];
    const made = await makeBundle(examples, new Set(types.flatMap(({ example }) => example ?? [])));
    // One mistake is told once.
    const isKnown = ({ file, line }: Problem) => types.some((each) => each.file === file && each.line === line);
    for (const { message, ...each } of [...types, ...made.problems.filter((each) => !isKnown(each))])
      problems.push({ ...each, message: withoutPaths(withoutPaths(message, realPath(folder)), folder) });

    const looked = new Set(checked.map(idOf));
    /** Whether TypeScript looked at an example, and at each block that it imports. */
    const isChecked = (example: Example): boolean => {
      const needs = new Set([idOf(example)]);
      // It grows on the way.
      for (const id of needs) for (const each of made.needs.get(id) ?? []) needs.add(each);
      return checked.includes(example) && [...needs].every((id) => looked.has(id));
    };

    const shown = new Map<Page, Map<number, Shown>>();
    const files: Files = new Map(made.files);
    for (const example of examples) {
      const { page, line, info } = example;
      const script = made.scripts.get(idOf(example));
      if (!info.live || !script) continue;
      const src = settings.base + script;
      const { texts } = settings.languages.find(({ code }) => code === page.language)!;
      // Two pages may show the same script, each in its language.
      let frame = script.replace(/js$/, 'html');
      for (let at = 2; files.has(frame); at++) frame = script.replace(/\.js$/, `-${at}.html`);
      if (info.live.frame) files.set(frame, { text: drawFrame(src, example.text, page, texts, settings.base) });
      const packages = made.packages.get(idOf(example)) ?? [`typescript ${typescript?.version}`];
      const about = {
        src: info.live.frame ? settings.base + frame : src,
        checked: isChecked(example) ? packages.join(', ') : '',
        ...(info.live.frame && { device: settings.base + made.device }),
      };
      shown.set(page, (shown.get(page) ?? new Map()).set(line, about));
    }
    const heights = new Set(examples.flatMap(({ info }) => info.live?.height ?? []));
    const rules = [...heights]
      .sort((a, b) => a - b)
      .map((height) => `[data-height="${height}"]{min-height:${height}px}`);
    const style = `@layer bs.components{${rules.join('')}}\n${made.css}`;
    return { problems, checked, shown, files, classes: made.classes, style };
  }

  return async (hasNew = false) => {
    if (hasNew) last = undefined;
    const { pages, problems, leftOut } = findPages(settings, out);
    if (!pages.length)
      fail(`there is no guide in ${settings.sources.map(({ from }) => relative(folder, from) || '.').join(', ')}`);
    const { address, pictures, ...links } = createLinks(settings, pages, {
      out,
      leftOut,
      ...(onOutside && { onOutside }),
    });
    const guides = pages.filter(({ original }) => !original);
    const live = await runExamples(guides);
    problems.push(...live.problems);
    if (check)
      for (const { file, advice } of guides)
        for (const [line, message] of advice) problems.push({ file: relative(folder, file), line, message });
    const find = {
      ...links,
      example: (page: Page, line: string): Answer & Partial<Shown> =>
        live.shown.get(page.original ?? page)?.get(Number(line)) ?? { src: '', checked: '' },
    };
    const files: Files = new Map(live.files);
    const site = createSite(settings, pages);
    const share = createShare(settings, pages);
    const box = await drawScript('box');
    const searches = new Map<string, string>();
    /** The file that the pages of a language search with, once one of them asks for it. */
    const searchOf = (language: string): string => {
      const known = searches.get(language);
      if (known) return known;
      // A script and not JSON: so a strict Content Security Policy needs no line for it.
      const text = `${box}\nexport default ${JSON.stringify(makeIndex(pages, language, settings.base))};\n`;
      // A new name for new words: a browser never uses those that it kept for an older page.
      const path = `assets/search-${language}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.js`;
      searches.set(language, path);
      files.set(path, { text });
      return path;
    };
    const classes = new Set<string>();
    /** The icon and the script of the site, by a name that follows what is in them. */
    const own = (
      [
        ['icon', drawIcon],
        ['site', drawOwn],
      ] as const
    ).flatMap(([name, line]) => {
      const file = name === 'icon' ? settings.icon : settings.script;
      if (!file) return [];
      const path = `assets/${name}-${createHash('sha256').update(file.data).digest('hex').slice(0, 10)}.${file.type}`;
      files.set(path, { text: file.data });
      return line(settings.base + path);
    });
    const soft = settings.softNav ? [drawSoft(`${settings.base}assets/soft.js`)] : [];
    const add = (file: string, view: View, head: string[], isLive = false) => {
      const key = createHash('sha1').update(JSON.stringify(view)).digest('hex');
      let last = bodies.get(file);
      if (last?.key !== key) {
        const body = drawBody(view);
        last = { key, body, classes: new Set() };
        // Only the classes of the theme: those in a guide have rules of their own.
        findClasses(body.replace(view.html, ''), last.classes);
        bodies.set(file, last);
      }
      const { body } = last;
      for (const each of last.classes) classes.add(each);
      files.set(file, {
        text: drawPage(view, settings.base, body, isLive, searchOf(view.language), [...own, ...soft, ...head]),
      });
    };

    /** What becomes of a guide: that of the last time, when nothing in it can be different. */
    async function drawGuide(page: Page): Promise<Pick<Drawn, 'html' | 'markdown'>> {
      const { language } = page.original ?? page;
      const { texts } = settings.languages.find(({ code }) => code === language)!;
      const last = before.get(page.path);
      if (
        last?.text === page.text &&
        last.texts === texts &&
        last.asked.every(({ kind, about, answer }) => JSON.stringify(find[kind](page, about)) === answer)
      )
        return last;
      const known = problems.length;
      const problem = (line: number, message: string) =>
        problems.push({ file: relative(folder, page.file), line, message });
      const asked: Drawn['asked'] = [];
      const ask = (kind: 'link' | 'picture') => (href: string, line: number) => {
        const answer = find[kind](page, href);
        asked.push({ kind, about: href, answer: JSON.stringify(answer) });
        const { problem: message, ...target } = answer;
        if (message) problem(line, message);
        return target;
      };
      const example = (line: number): Shown => {
        const answer = find.example(page, String(line));
        asked.push({ kind: 'example', about: String(line), answer: JSON.stringify(answer) });
        return answer as Shown;
      };
      const options = {
        colours,
        texts,
        link: ask('link'),
        picture: ask('picture'),
        example,
        problem,
        markdown: settings.markdown,
      };
      const drawn = await render(page.text, options);
      // One with a problem is drawn again, to tell it again.
      if (problems.length === known) before.set(page.path, { text: page.text, texts, asked, ...drawn });
      return drawn;
    }

    const extraHead = (view: View, path: string, isHome = false, isMissing = false) =>
      settings.head?.({
        path,
        title: view.title,
        description: view.description,
        language: view.language,
        isHome,
        isMissing,
      }) ?? [];
    for (const page of pages) {
      const { html, markdown } = await drawGuide(page);
      // A page always has a first heading.
      const hasHeading = page.headings.some(({ level }) => level === 1);
      const view = site.guide(page, (hasHeading ? '' : `<h1>${escapeHtml(page.title)}</h1>\n`) + html);
      const file = toFile(page.path);
      add(
        file,
        view,
        [...share.head(view, page.path, page), ...extraHead(view, page.path, page.home)],
        live.shown.has(page.original ?? page),
      );
      if (!page.original)
        files.set(file.replace(/html$/, 'md'), {
          text: (hasHeading ? '' : `# ${escapeText(page.title)}\n\n`) + markdown,
        });
    }
    problems.push(...addMoved(settings, pages, address, files), ...checkNav(settings, address));
    for (const [path, view] of site.homes())
      add(toFile(path), view, [...share.head(view, path), ...extraHead(view, path, true)]);
    const missing = site.missing();
    add('404.html', missing, extraHead(missing, '/404.html', false, true));
    files.set('llms.txt', { text: share.list(site.contents()) });
    const sitemap = share.sitemap();
    if (sitemap) files.set('sitemap.xml', { text: sitemap });
    if (share.picture) files.set(...share.picture);
    const theme = settings.theme === undefined ? undefined : readTheme(settings.theme, folder);
    for (const file of theme?.files ?? []) onOutside?.(file);
    for (const [path, copy] of theme?.copies ?? []) files.set(path, { copy });
    const style = drawStyle(classes, colours.css(), theme);
    problems.push(...(theme?.problems ?? []), ...style.problems);
    stopOn(problems);

    files.set(PLAIN.style, { text: style.css });
    files.set(PLAIN.script, { text: await drawScript('index') });
    if (settings.softNav) files.set('assets/soft.js', { text: await drawScript('soft') });
    if (live.shown.size) {
      const all = new Set([...classes, 'sr-only', ...live.classes]);
      files.set(LIVE.style, { text: drawStyle(all, colours.css(), theme, live.style).css });
      files.set(LIVE.script, { text: await drawScript('live') });
    }
    // Their names stay. What is in them is in the address, or a browser would show a new page with the style of the old.
    const shared = [PLAIN.style, PLAIN.script, LIVE.style, LIVE.script, 'assets/soft.js'].flatMap((path) => {
      const file = files.get(path);
      if (!file || !('text' in file)) return [];
      const address = escapeHtml(settings.base + path, true);
      return [
        [`"${address}"`, `"${address}?v=${createHash('sha256').update(file.text).digest('hex').slice(0, 10)}"`],
      ] as const;
    });
    for (const [path, file] of files) {
      if (!path.endsWith('.html') || !('text' in file)) continue;
      const [head, ...rest] = String(file.text).split('</head>');
      files.set(path, {
        text: [shared.reduce((text, [from, to]) => text.replace(from, to), head!), ...rest].join('</head>'),
      });
    }
    for (const [path, file] of pictures) files.set(decode(path.slice(1)), { copy: file });
    checkPaths(files);
    return { pages: guides.length, examples: live.checked.length, files };
  };
}

export interface Built {
  pages: number;
  /** A Content Security Policy that the site works under. */
  policy: string;
}

/** Builds the site of a folder. Nothing is written when there is a problem. */
export async function build(folder: string, out = 'dist', { check = false } = {}): Promise<Built> {
  const settings = await readConfig(folder);
  const output = openOutput(settings, resolve(folder, out));
  const draw = await createDrawing(settings, output.folder, { check });
  const { pages, examples, files } = await draw();
  writeFiles(output, files);
  const policy = policyFor(settings.base);
  await settings.onBuilt?.({
    outDir: output.folder,
    pages,
    examples,
    policy,
    files: [...files.keys()].sort(),
  });
  return { pages, policy };
}

/** Looks for everything that is wrong in the guides of a folder, and writes nothing. */
export async function check(folder: string): Promise<Pick<Site, 'pages' | 'examples'>> {
  const draw = await createDrawing(await readConfig(folder), realPath(resolve(folder, 'dist')), { check: true });
  return draw();
}
