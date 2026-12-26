import { createHash } from 'node:crypto';
import {
  createHighlighterCore,
  type HighlighterCore,
  type LanguageInput,
  type ThemedTokenWithVariants,
} from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import { bundledLanguages } from 'shiki/langs';

const USUAL = { light: 'github-light-default', dark: 'github-dark-default' };
// In the order of shiki's bits for them.
const STYLES = ['font-style:italic', 'font-weight:bold', 'text-decoration:underline', 'text-decoration:line-through'];

/** One for the whole run: its grammars take most of the memory. */
let shared: Promise<HighlighterCore> | undefined;
const highlighter = () =>
  (shared ??= createHighlighterCore({
    engine: createOnigurumaEngine(import('shiki/wasm')),
    themes: [import('shiki/themes/github-light-default.mjs'), import('shiki/themes/github-dark-default.mjs')],
    langs: [],
  }));

/** What is used of a theme of VS Code. */
export interface VSCodeTheme {
  colors?: Record<string, string>;
  tokenColors: { scope?: string | string[]; settings: { foreground?: string; fontStyle?: string } }[];
}
export interface CodeThemes {
  light: VSCodeTheme;
  dark: VSCodeTheme;
}

export interface Run {
  text: string;
  /** The class with its colours; empty for the colour of the text. */
  name: string;
}

export interface Colours {
  /** Gets a language ready. One that nobody knows stays plain. */
  load: (language: string) => Promise<void>;
  /** The lines of a code, each in parts of one colour. */
  lines: (code: string, language: string) => Run[][];
  /** The rules for every class given so far, in an order that does not depend on the pages. */
  css: () => string;
}

/** Colours by class and not by `style`, so that a page needs no inline styles and is smaller. */
export async function createColours(own?: CodeThemes): Promise<Colours> {
  const shiki = await highlighter();
  /** Shiki keeps themes by name, and two may have the same: these get one that says what is in them. */
  async function add(type: 'light' | 'dark', { colors = {}, tokenColors }: VSCodeTheme): Promise<string> {
    const name = createHash('sha256')
      .update(JSON.stringify([type, colors, tokenColors]))
      .digest('hex');
    await shiki.loadTheme({ name, type, colors, tokenColors });
    return name;
  }
  const themes = own ? { light: await add('light', own.light), dark: await add('dark', own.dark) } : USUAL;
  const plain = [shiki.getTheme(themes.light).fg, shiki.getTheme(themes.dark).fg].join('-').toLowerCase();
  const ready = new Set<string>();
  const rules = new Map<string, string>();

  function className({ light, dark }: ThemedTokenWithVariants['variants']): string {
    const colours = `${light!.color}-${dark!.color}`.toLowerCase();
    const style = Math.max(light!.fontStyle ?? 0, 0);
    if (!style && colours === plain) return '';
    const name = `k-${colours.replaceAll('#', '')}${style ? `-${style}` : ''}`;
    const styles = STYLES.filter((_, bit) => style & (1 << bit));
    rules.set(name, `.${name}{${[`color:light-dark(${colours.replace('-', ',')})`, ...styles].join(';')}}`);
    return name;
  }

  return {
    async load(language) {
      if (ready.has(language) || !Object.hasOwn(bundledLanguages, language)) return;
      await shiki.loadLanguage(bundledLanguages[language as keyof typeof bundledLanguages] as LanguageInput);
      ready.add(language);
    },
    lines(code, language) {
      if (!ready.has(language)) return code.split('\n').map((text) => [{ text, name: '' }]);
      // Without a limit of time, or a busy computer would leave out colours.
      return shiki.codeToTokensWithThemes(code, { lang: language, themes, tokenizeTimeLimit: 0 }).map((line) => {
        const runs: Run[] = [];
        for (const { content, variants } of line) {
          const last = runs.at(-1);
          const name = className(variants);
          // Spaces have no colour to see.
          if (last && (last.name === name || !content.trim())) last.text += content;
          else runs.push({ text: content, name });
        }
        return runs;
      });
    },
    css: () =>
      [...rules.keys()]
        .sort()
        .map((name) => rules.get(name)!)
        .join('\n'),
  };
}
