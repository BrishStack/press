import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NAMES } from './config/index.js';
import { fail } from './fail.js';
import { version } from './index.js';

const FILES = {
  'press.config.ts': `import { defineConfig } from '@brishstack/press';

export default defineConfig({
  title: 'My guides',
});
`,
  'docs/index.md': `# My guides

This is the first page. Change it in \`docs/index.md\`.

Go on with [the first guide](first-guide.md).
`,
  'docs/first-guide.md': `# The first guide

Each Markdown file in \`docs\` is a page. Its title is the heading at the top.

## Next

> [!TIP]
> Keep \`npx bspress dev\` running while you write. The page follows what you save.

Back to [the first page](index.md).
`,
};
const PACKAGE = {
  private: true,
  type: 'module',
  scripts: { dev: 'bspress dev', build: 'bspress build', preview: 'bspress preview' },
  devDependencies: { '@brishstack/press': `^${version}`, vite: '^8.0.0' },
};

/** Writes the smallest site that works, and gives the commands to go on with. Never touches what is there. */
export function init(folder: string): { files: string[]; next: string[] } {
  const isThere = (name: string) => lstatSync(join(folder, name), { throwIfNoEntry: false }) !== undefined;
  const there = ['docs', ...NAMES].find(isThere);
  if (there) fail(`"${there}" is here already, so this folder may have a site. Nothing was changed`);

  const files: Record<string, string> = { ...FILES };
  const own = 'package.json';
  const next = ['npx bspress dev'];
  if (!isThere(own)) {
    files[own] = `${JSON.stringify(PACKAGE, null, 2)}\n`;
    next.unshift('npm install');
  } else if (!existsSync(join(folder, own)) || !readFileSync(join(folder, own), 'utf8').includes('"@brishstack/press"'))
    next.unshift('npm install --save-dev @brishstack/press vite');

  mkdirSync(join(folder, 'docs'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text, { flag: 'wx' });
  return { files: Object.keys(files), next };
}
