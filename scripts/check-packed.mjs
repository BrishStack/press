#!/usr/bin/env node
// Installs the packed package into an empty project, and builds a site there.
//
//   npm run build && npm run check:packed
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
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
  execFileSync('npm', ['install', '--no-audit', '--no-fund', packed], { cwd: app, stdio: 'pipe' });

  const own = readdirSync(join(app, 'node_modules/@brishstack/press')).sort().join();
  report('it has only the package in it', own === 'LICENSE,README.md,dist,package.json,src', own);
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  report('it needs two packages', Object.keys(dependencies).join() === 'markdown-it,shiki', Object.keys(dependencies));

  writeFileSync(join(app, 'docs/index.md'), '# Tea\n\n```ts\nconst a = 1;\n```\n');
  writeFileSync(
    join(app, 'press.config.ts'),
    `import { type Config, defineConfig } from '@brishstack/press';
const config: Config = { title: 'Shop' };
export default defineConfig(config);
// @ts-expect-error no such setting
defineConfig({ titel: 'Shop' });`,
  );
  const built = spawnSync('npx', ['bspress', 'build'], { cwd: app, encoding: 'utf8', timeout: 60_000 });
  report('bspress builds a site', built.status === 0, built.stderr || built.stdout);
  if (built.status === 0) {
    const page = readFileSync(join(app, 'dist/index.html'), 'utf8');
    report('with colours and settings', /<title>Tea · Shop<\/title>[\s\S]*class="k-/.test(page), page);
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
