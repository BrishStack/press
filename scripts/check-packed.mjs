#!/usr/bin/env node
// Installs the packed package into an empty project, beside the BrishStack packages it needs as peers, and builds
// a site there.
//
//   npm run build && npm run check:packed
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const siblings = [
  ...['js/packages/signals', 'js/packages/core', 'js/packages/web', 'css', 'icons', 'primitives', 'ui'],
].map((name) => join(root, '..', name));
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-packed-'));
function report(label, passed, detail) {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
  if (passed) return;
  console.error(detail);
  process.exitCode = 1;
}
try {
  const out = execFileSync('npm', ['pack', '--json', '--pack-destination', temp], { cwd: root, encoding: 'utf8' });
  const packed = join(temp, Object.values(JSON.parse(out))[0].filename);
  const app = join(temp, 'app');
  mkdirSync(join(app, 'docs'), { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'app', private: true, type: 'module' }));
  // npm brings `vite` by itself, as a peer.
  execFileSync('npm', ['install', '--no-audit', '--no-fund', packed, ...siblings], { cwd: app, stdio: 'pipe' });

  const own = readdirSync(join(app, 'node_modules/@brishstack/press')).sort().join();
  report('it has only the package in it', own === 'LICENSE,README.md,dist,package.json,src', own);
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  report('it needs two packages', Object.keys(dependencies).join() === 'markdown-it,shiki', Object.keys(dependencies));

  writeFileSync(join(app, 'docs/index.md'), '# Tea\n\n```ts\nconst a = 1;\n```\n');
  writeFileSync(
    join(app, 'press.config.ts'),
    `import { type Config, defineConfig } from '@brishstack/press';
import { Header } from '@brishstack/press/theme';
import { html } from '@brishstack/web/html';
const config: Config = {
  title: 'Shop',
  theme: './theme.css',
  parts: { Header: (view) => html\`<div>\${Header(view)}<p class="sr-only">New &amp; \${view.title}</p></div>\` },
};
export default defineConfig(config);
// @ts-expect-error no such setting
defineConfig({ titel: 'Shop' });`,
  );
  writeFileSync(join(app, 'theme.css'), '@theme { --color-primary: #7c2d92; }');
  const built = spawnSync('npx', ['bspress', 'build'], { cwd: app, encoding: 'utf8', timeout: 60_000 });
  report('bspress builds a site', built.status === 0, built.stderr || built.stdout);
  if (built.status === 0) {
    const page = readFileSync(join(app, 'dist/index.html'), 'utf8');
    report('with colours and settings', /<title>Tea · Shop<\/title>[\s\S]*class="k-/.test(page), page);
    report('with a part of its own', /<header[\s\S]*<p class="sr-only">New &amp; Tea<\/p>/.test(page), page);
    const files = readdirSync(join(app, 'dist/assets'));
    report(
      'with one style and one script',
      files
        .map((name) => name.split('.').at(-1))
        .sort()
        .join() === 'css,js',
      files,
    );
    const css = readFileSync(join(app, 'dist/assets', files.find((name) => name.endsWith('.css')) ?? ''), 'utf8');
    report('with its own colour', css.includes('#7c2d92'), css.slice(0, 500));
  }
  const wrong = spawnSync('npx', ['bspress', 'biuld'], { cwd: app, encoding: 'utf8', timeout: 60_000 });
  report('a mistake ends with an error', wrong.status === 1 && wrong.stderr.includes('biuld'), wrong.stderr);

  // Every type is checked, also those of the package: it may need none of `markdown-it`, `shiki` or `vite`.
  for (const name of ['markdown-it', 'shiki', 'vite'])
    rmSync(join(app, 'node_modules', name), { recursive: true, force: true });
  const compilerOptions = {
    ...{ noEmit: true, strict: true, skipLibCheck: false, module: 'nodenext', target: 'es2022', types: [] },
  };
  writeFileSync(join(app, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: ['press.config.ts'] }));
  const tsc = process.env.TSC ?? join(root, 'node_modules/.bin/tsc');
  const types = spawnSync(tsc, ['-p', '.'], { cwd: app, encoding: 'utf8' });
  report('it has its types', types.status === 0, types.stdout);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
