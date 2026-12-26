import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createEngine } from '@brishstack/css';
import type { Problem } from '../fail.js';
import type { Theme } from './theme.js';

/** What made the last style of each kind: `dev` makes nearly the same one again and again. */
const engines = new Map<boolean, { text: string; engine: ReturnType<typeof createEngine> }>();

/** Beside the sources, which are in the package too: `dist` has no copy. */
const OWN = new URL('../../src/theme/press.css', import.meta.url);
/** Only for pages with live examples. */
const LIVE = new URL('../../src/theme/live.css', import.meta.url);
const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&amp;': '&' };

/** Keeps the dark values from paper, which is white: those of the theme, of the user and of the examples. */
const onScreen = (css: string): string =>
  css
    .replace(/@media \((prefers-color-scheme:\s*dark)\)\s*\{/g, '@media screen and ($1){')
    .replace(/(?<=^|[{};]\s*)\.dark\s*\{[^{}]*\}/g, '@media screen{$&}');

/** Adds the classes in the markup of the theme to a set. */
export function findClasses(html: string, found: Set<string>): void {
  for (const [, double, single, bare] of html.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi))
    for (const name of (double ?? single ?? bare)!
      .replace(/&(?:lt|gt|quot|amp);/g, (each) => ENTITIES[each]!)
      .split(/\s+/))
      found.add(name);
}

/**
 * The stylesheet of a site. `colours` are the rules for code, `theme` the user's own file, and `live` what the examples
 * need: pages with one get a stylesheet of their own, since classes in two files would not keep their order.
 */
export function drawStyle(classes: Set<string>, colours: string, theme?: Pick<Theme, 'name' | 'text'>, live?: string) {
  const problems: Problem[] = [];
  const own = theme?.text ?? '';
  const ui = readFileSync(createRequire(import.meta.url).resolve('@brishstack/ui/theme.css'), 'utf8');
  const examples = live === undefined ? [] : [readFileSync(LIVE, 'utf8'), live];
  const text = ['@import "@brishstack/css";', ui, readFileSync(OWN, 'utf8'), ...examples, colours, own].join('\n');
  const kind = live !== undefined;
  if (engines.get(kind)?.text !== text) engines.set(kind, { text, engine: createEngine(text) });
  const { css, warnings } = engines.get(kind)!.engine.build(classes, { minify: true });
  // Classes that are not of `css`, such as those of press.css, are no mistake.
  for (const message of warnings)
    if (!message.startsWith('Unknown class')) problems.push({ file: theme!.name, message });
  return { css: onScreen(css), problems };
}
