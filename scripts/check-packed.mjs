#!/usr/bin/env node
// Installs the packed package into an empty project, beside the BrishStack packages it needs as peers, and builds
// a site there, also one with a live example, and checks it. Then makes one with `init`, and shows it with `dev` and `preview`.
//
//   npm run build && npm run check:packed
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const siblings = [
  ...[
    'js/packages/signals',
    'js/packages/core',
    'js/packages/web',
    'js/packages/compiler',
    'css',
    'icons',
    'primitives',
    'ui',
  ],
].map((name) => join(root, '..', name));
const tsc = process.env.TSC ?? join(root, 'node_modules/.bin/tsc');
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-packed-'));
function report(label, passed, detail) {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
  if (passed) return;
  console.error(detail);
  process.exitCode = 1;
}
/** Starts a command that goes on, asks it for its first page, and ends it as Ctrl+C does. */
async function tryServer(command, cwd, text, label = command) {
  // Not `localhost`: another program may have the same port on its other address.
  const child = spawn(join(cwd, 'node_modules/.bin/bspress'), [command, '--port', '0', '--host', '127.0.0.1'], { cwd });
  const ended = new Promise((resolve) => child.once('exit', (code, signal) => resolve(signal ?? code)));
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (said += part));
  try {
    const late = Date.now() + 30_000;
    while (!said.includes('Ctrl+C') && child.exitCode === null && Date.now() < late)
      await new Promise((resolve) => setTimeout(resolve, 50));
    const url = /http:\S+/.exec(said)?.[0];
    const page = url ? await (await fetch(url)).text() : '';
    report(`${label} shows the site`, page.includes(text), said + page);
    if (command === 'dev') {
      // Without both, no page hears of a change.
      const client = await (await fetch(new URL('/@vite/client', url))).text();
      const needs = /import ["'](\/@fs\/[^"']+)["']/.exec(client)?.[1];
      const type = needs && (await fetch(new URL(needs, url))).headers.get('content-type');
      report(`${label} sends the client that listens`, type === 'text/javascript', `${needs} ${type}`);
    }
    child.kill('SIGINT');
    report(`${label} ends with Ctrl+C`, (await ended) === 'SIGINT', said);
    const after = url ? await fetch(url).catch(() => 'gone') : '';
    report(`${label} leaves nothing running`, after === 'gone', said);
  } finally {
    child.kill('SIGKILL');
  }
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
  const others = Object.keys(dependencies).filter((name) => !name.startsWith('@brishstack/'));
  report('it needs two packages of others', others.join() === 'markdown-it,shiki', others);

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
      'with one style, one script and what the search loads',
      files
        .map((name) => name.split('.').at(-1))
        .sort()
        .join() === 'css,js,js',
      files,
    );
    const css = readFileSync(join(app, 'dist/assets', files.find((name) => name.endsWith('.css')) ?? ''), 'utf8');
    report('with its own colour', css.includes('#7c2d92'), css.slice(0, 500));
  }
  // Inside of the app, so that it finds the same packages.
  mkdirSync(join(app, 'soft/docs'), { recursive: true });
  writeFileSync(join(app, 'soft/docs/index.md'), '# Tea\n');
  writeFileSync(join(app, 'soft/press.config.js'), 'export default { softNav: true };');
  const soft = spawnSync('npx', ['bspress', 'build'], { cwd: join(app, 'soft'), encoding: 'utf8', timeout: 60_000 });
  report(
    'softNav says that the router is missing',
    soft.stderr.includes('npm install @brishstack/router'),
    soft.stderr,
  );
  // A live example, and the check of it.
  const example = (variant) =>
    `# Tea\n\n\`\`\`tsx live\nimport { Button } from '@brishstack/ui/button';\n\nexport default () => <Button variant="${variant}">Pour</Button>;\n\`\`\`\n`;
  const bspress = (...args) => spawnSync('npx', ['bspress', ...args], { cwd: app, encoding: 'utf8', timeout: 60_000 });
  writeFileSync(join(app, 'docs/index.md'), example('primary'));
  const without = bspress('check');
  report('check says that TypeScript is missing', /npm install .*typescript/.test(without.stderr), without.stderr);
  symlinkSync(join(dirname(dirname(tsc)), 'typescript'), join(app, 'node_modules/typescript'));
  const good = bspress('check');
  report('check finds no mistake', good.stdout.startsWith('Checked 1 page and 1 example: no prob'), good.stderr);
  const checked = bspress('build', '--check');
  const page = checked.status === 0 ? readFileSync(join(app, 'dist/index.html'), 'utf8') : '';
  const script = /data-live="\/([^"]+)"/.exec(page)?.[1];
  report('a live example has its script', script && existsSync(join(app, 'dist', script)), checked.stderr + page);
  report('and says what it was checked with', page.includes('Checked with ui 0.'), page);
  writeFileSync(join(app, 'docs/index.md'), example('nope'));
  const mistake = bspress('check');
  report('check tells a mistake', mistake.status === 1 && mistake.stderr.includes('docs/index.md:6 '), mistake.stderr);
  rmSync(join(app, 'node_modules/typescript'));

  const wrong = spawnSync('npx', ['bspress', 'biuld'], { cwd: app, encoding: 'utf8', timeout: 60_000 });
  report('a mistake ends with an error', wrong.status === 1 && wrong.stderr.includes('biuld'), wrong.stderr);

  // Not only plain letters: an address has these in another form.
  const site = join(temp, 'my বই site');
  mkdirSync(site);
  const cli = join(app, 'node_modules/.bin/bspress');
  const init = (cwd) => spawnSync(cli, ['init'], { cwd, encoding: 'utf8', timeout: 60_000 });
  const first = init(site);
  report('init makes a site', first.status === 0 && first.stdout.includes('npm install'), first.stderr);
  // Its package.json names a version that is not published yet.
  cpSync(join(app, 'node_modules'), join(site, 'node_modules'), { recursive: true, verbatimSymlinks: true });
  const again = init(site);
  report('init changes nothing the second time', again.status === 1 && again.stderr.includes('"docs"'), again.stderr);
  for (const [name, version] of Object.entries(JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')).scripts))
    report(`it has the script ${name}`, version === `bspress ${name}`, version);
  // Settings of the project for other tools, which are not for press.
  const ran = join(temp, 'ran');
  const postcss = `require('fs').writeFileSync(${JSON.stringify(ran)}, ''); module.exports = { plugins: [] };`;
  writeFileSync(join(site, 'postcss.config.cjs'), postcss);
  await tryServer('dev', site, 'My guides');
  report('dev does not run postcss.config.cjs', !existsSync(ran), 'it did');
  rmSync(ran, { force: true });
  report('dev writes nothing', !readdirSync(site).includes('dist'), readdirSync(site));
  const made = spawnSync('npm', ['run', 'build'], { cwd: site, encoding: 'utf8', timeout: 60_000 });
  report('what init made builds', made.stdout.includes('Built 2 pages in dist'), made.stderr);
  report('build does not run postcss.config.cjs', !existsSync(ran), 'it did');
  await tryServer('preview', site, 'My guides');
  report('preview does not run postcss.config.cjs', !existsSync(ran), 'it did');
  // Node shows the line in the file as it was written, which a unit test cannot see.
  writeFileSync(
    join(site, 'press.config.ts'),
    `type Name = string;\n\nexport default {\n  parts: { Side: (view) => view.nope.length as Name },\n};`,
  );
  const failed = spawnSync('npx', ['bspress', 'build'], { cwd: site, encoding: 'utf8', timeout: 60_000 });
  writeFileSync(
    join(site, 'press.config.ts'),
    `setTimeout(() => {\n  throw new Error('late');\n});\nPromise.reject(new Error('later'));\nexport default {};`,
  );
  await tryServer('dev', site, 'My guides', 'dev, with settings that fail late,');
  report('a failing part is told with its line', failed.stderr.includes('(press.config.ts:4)'), failed.stderr);

  // Where a project reaches only the packages that it names itself, as with pnpm: the example of the guide, as written.
  const strict = join(temp, 'strict');
  mkdirSync(join(strict, 'docs'), { recursive: true });
  writeFileSync(join(strict, 'docs/index.md'), '# Tea\n');
  const guide = readFileSync(join(root, 'docs/settings.md'), 'utf8').split('\n## `parts`\n')[1];
  writeFileSync(join(strict, 'press.config.ts'), /```ts press\.config\.ts\n([\s\S]*?)```\n/.exec(guide)[1]);
  const packing = ['pack', '--json', '--ignore-scripts', '--pack-destination', strict, ...siblings];
  const packs = Object.values(JSON.parse(execFileSync('npm', packing, { encoding: 'utf8' })));
  // They are not on npm yet, so each comes from its file.
  const overrides = Object.fromEntries(packs.map(({ name, filename }) => [name, `file:./${filename}`]));
  const named = { '@brishstack/press': `file:${packed}`, '@brishstack/web': overrides['@brishstack/web'] };
  const about = {
    name: 'strict',
    private: true,
    type: 'module',
    devDependencies: { ...named, vite: '^8.0.0' },
    overrides,
  };
  writeFileSync(join(strict, 'package.json'), JSON.stringify(about));
  const linked = ['install', '--install-strategy=linked', '--no-audit', '--no-fund'];
  execFileSync('npm', linked, { cwd: strict, stdio: 'pipe' });
  const reached = readdirSync(join(strict, 'node_modules/@brishstack')).join();
  report('only the named packages are in reach', reached === 'press,web', reached);
  const strictly = spawnSync('npx', ['bspress', 'build'], { cwd: strict, encoding: 'utf8', timeout: 60_000 });
  const part = strictly.status === 0 ? readFileSync(join(strict, 'dist/index.html'), 'utf8') : '';
  report('the part in the guide works there', /<header[\s\S]*a lot of tea/.test(part), strictly.stderr + part);

  // Every type is checked, also those of the package: it may not need `shiki` or `vite`. The setting `markdown` has the
  // type of `markdown-it`, which comes with press.
  for (const name of ['shiki', 'vite']) rmSync(join(app, 'node_modules', name), { recursive: true, force: true });
  const compilerOptions = {
    ...{ noEmit: true, strict: true, skipLibCheck: false, module: 'nodenext', target: 'es2022', types: [] },
  };
  writeFileSync(join(app, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: ['press.config.ts'] }));
  const types = spawnSync(tsc, ['-p', '.'], { cwd: app, encoding: 'utf8' });
  report('it has its types', types.status === 0, types.stdout);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
