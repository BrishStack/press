import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs, { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build, createDrawing } from '../src/build/index.js';
import { readConfig } from '../src/config/index.js';
import { guard, readFiles } from '../src/dev/send.js';
import { dev, type Served } from '../src/dev/index.js';
import { preview } from '../src/dev/preview.js';
import { folder, png, settings } from './folder.js';
import { ask } from './request.js';

vi.setConfig({ testTimeout: 20_000 });
const running: Served[] = [];
afterEach(async () => {
  for (const server of running.splice(0)) await server.close();
});

const place = { port: 0, host: 'localhost' };
/** Starts `bspress dev`, and keeps what it says. */
async function start(root: string) {
  const said: string[] = [];
  const say = (text: string) => said.push(text);
  const server = await dev(root, { ...place, print: say, error: (text) => say(`! ${text}`) });
  running.push(server);
  const get = (path: string, options = {}) => ask(server.urls[0]!, path, options);
  /** Waits until an address says this. */
  const shows = (path: string, text: string, status = 200) =>
    expect
      .poll(
        async () => {
          const reply = await get(path);
          return [reply.status, reply.body.includes(text) ? text : reply.body];
        },
        { timeout: 4000 },
      )
      .toEqual([status, text]);
  const write = (name: string, text: string | Uint8Array) => writeFileSync(join(root, name), text);
  return { server, said, get, shows, write };
}
/** The script that only `bspress dev` adds. */
const LIVE = /<script type="module">\nimport[\s\S]*?<\/script>\n/;

describe('bspress dev', () => {
  it('serves what a build makes, but for the script that listens', async () => {
    const site = fileURLToPath(new URL('site', import.meta.url));
    const out = join(folder(), 'out');
    await build(site, out);
    const { get, server } = await start(site);
    expect(server.urls[0]).toMatch(/^http:\/\/localhost:\d+\/tea-shop\/$/);
    const files = readFiles(out);
    expect(files.size).toBeGreaterThan(12);
    for (const name of files.keys()) {
      const built = readFileSync(join(out, name), 'utf8');
      expect(built).not.toContain('@vite');
      const { status, body } = await get(`/tea-shop/${name}`);
      expect(status, name).toBe(200);
      if (name.endsWith('.html')) expect(body, name).toMatch(LIVE);
      expect(body.replace(LIVE, ''), name).toBe(built);
    }
  });

  it('answers as a web server does', async () => {
    const root = folder({
      'docs/index.md': '# A\n\n![p](p.png)',
      'docs/a b/বই.md': '# Book',
      'docs/p.png': png(1, 1),
      'press.config.js': settings({ base: '/x', moved: { '/old': '/' } }),
    });
    const { get } = await start(root);
    expect(await get('/x/')).toMatchObject({ status: 200, type: 'text/html; charset=utf-8' });
    expect(await get('/x/p.png')).toMatchObject({ status: 200, type: 'image/png' });
    expect(await get('/x/assets/press.css')).toMatchObject({ status: 200, type: 'text/css; charset=utf-8' });
    expect(await get('/x/assets/press.js')).toMatchObject({ status: 200, type: 'text/javascript; charset=utf-8' });
    expect((await get('/x/old/')).body).toContain('url=/x/"');
    expect(await get('/x')).toMatchObject({ status: 301, location: '/x/' });
    const book = `/x/a%20b/${encodeURIComponent('বই')}`;
    expect(await get(`${book}?q=1`)).toMatchObject({ status: 301, location: `${book}/?q=1` });
    expect(await get(`${book}/?q=1`)).toMatchObject({ status: 200 });
    for (const path of ['/', '/x/nope', '/x/nope/', '/x/p.png/', '/x/%', '/x/a.constructor', '//evil.example/x', '/y/'])
      expect(await get(path), path).toMatchObject({
        status: 404,
        type: 'text/html; charset=utf-8',
        body: expect.stringContaining('There is no page at this address'),
      });
    expect(await get('/x/', { method: 'HEAD' })).toMatchObject({ status: 200, body: '' });
    expect(await get('/x/', { method: 'POST' })).toMatchObject({ status: 405 });
  });

  it('shows changed, new, renamed and deleted guides, also in the lists of others', async () => {
    const root = folder({ 'docs/index.md': '# A\n\n[b](b.md#one)', 'docs/b.md': '# Bee\n\n## One' });
    const { shows, write, get } = await start(root);
    await shows('/', '>Bee</a>');
    write('docs/b.md', '# Bear\n\n## One\n\nText.');
    await shows('/b/', 'Text.');
    await shows('/', '>Bear</a>');
    write('docs/c.md', '# Cat');
    await shows('/', '>Cat</a>');
    renameSync(join(root, 'docs/c.md'), join(root, 'docs/d.md'));
    await shows('/d/', 'Cat');
    expect(await get('/c/')).toMatchObject({ status: 404 });
    rmSync(join(root, 'docs/d.md'));
    await shows('/d/', 'There is no page at this address', 404);
    // The guide that links there did not change.
    write('docs/b.md', '# Bear\n\n## Two');
    await shows('/', 'docs/index.md:3 there is no section "#one" in docs/b.md', 500);
    write('docs/b.md', '# Bear\n\n## One');
    await shows('/', '>Bear</a>');
    mkdirSync(join(root, 'docs/deep/er'), { recursive: true });
    write('docs/deep/er/e.md', '# Eel');
    await shows('/deep/er/e/', 'Eel');
    // What was kept from before is what a build makes now.
    const out = join(folder(), 'out');
    await build(root, out);
    for (const path of ['', 'b/', 'deep/er/e/'])
      expect((await get(`/${path}`)).body.replace(LIVE, '')).toBe(readFileSync(join(out, path, 'index.html'), 'utf8'));
  });

  it('shows changed pictures, settings, their imports, the theme and the parts', async () => {
    const root = folder({
      'docs/index.md': '# A\n\n![p](p.png)',
      'docs/p.png': png(1, 1),
      'lib/name.ts': `export const name = 'Tea';`,
      'press.config.ts': `import { name } from './lib/name.ts';\nexport default { title: name, theme: 't.css', codeTheme: { light: 'c.json', dark: 'c.json' }, parts: { Pager: () => name } };`,
      'docs/code.md': '```js\n// tea\n```',
      'c.json': '{ "tokenColors": [{ "scope": "comment", "settings": { "foreground": "#a1a2a3" } }] }',
      't.css': '@theme { --color-primary: #111112; }',
    });
    const { shows, write } = await start(root);
    await shows('/', 'width="1"');
    write('docs/p.png', png(7, 1));
    await shows('/', 'width="7"');
    write('lib/name.ts', `export const name = 'Milk';`);
    await shows('/', '<title>A · Milk</title>');
    await shows('/', 'Milk</main>');
    write('t.css', '@theme { --color-primary: #212223; }');
    await shows('/assets/press.css', '#212223');
    await shows('/code/', 'k-a1a2a3-a1a2a3');
    write('c.json', '{ "tokenColors": [{ "scope": "comment", "settings": { "foreground": "#b1b2b3" } }] }');
    await shows('/code/', 'k-b1b2b3-b1b2b3');
    await shows('/assets/press.css', '#b1b2b3');
    rmSync(join(root, 't.css'));
    await shows('/', '"theme": there is no file "t.css"', 500);
    write('press.config.ts', `export default { base: '/new' };`);
    await shows('/new/', '<title>A</title>');
    rmSync(join(root, 'press.config.ts'));
    await shows('/', '<title>A</title>');
    write('press.config.mjs', settings({ title: 'Again' }));
    await shows('/', '<title>A · Again</title>');
  });

  it('shows a new translation, and a new picture for other sites', async () => {
    const root = folder({
      'docs/a.md': '# A',
      'docs/bn/index.md': '# চা',
      'p.png': png(1, 1),
      'press.config.js': settings({
        site: 'https://tea.example',
        picture: { from: 'p.png', text: 'Tea' },
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
      }),
    });
    const { shows, write, get } = await start(root);
    await shows('/bn/a/', 'role="note"');
    expect(await get('/a/index.md')).toMatchObject({
      status: 200,
      type: 'text/markdown; charset=utf-8',
      body: '# A\n',
    });
    write('p.png', png(9, 1));
    await shows('/a/', 'og:image:width" content="9"');
    write('docs/bn/a.md', '# ক');
    await shows('/bn/a/', '>ক</h1>');
    expect((await get('/bn/a/')).body).not.toContain('role="note"');
    rmSync(join(root, 'docs/bn/a.md'));
    await shows('/bn/a/', 'role="note"');
  });

  it('runs an example with a new file that it now finds', async () => {
    const example = `import { cup } from './cup.js';
const all = import.meta.glob('./all/*.ts', { eager: true, import: 'default' });
export default () => <p>{cup}{Object.values(all).join()}</p>;`;
    const root = folder({
      'docs/index.md': `# A\n\n\`\`\`tsx live\n${example}\n\`\`\`\n`,
      'docs/cup.ts': "export const cup = 'the first';",
      'docs/all/a.ts': "export default 'one of all';",
    });
    const { get, write } = await start(root);
    const script = async () => {
      const [, path = ''] = /data-live="([^"]+)"/.exec((await get('/')).body) ?? [];
      return (await get(path)).body;
    };
    expect(await script()).toMatch(/the first[\s\S]*one of all|one of all[\s\S]*the first/);
    write('docs/all/b.ts', "export default 'two of all';");
    await expect.poll(script, { timeout: 4000 }).toContain('two of all');
    // What an import finds first.
    write('docs/cup.js', "export const cup = 'the second';");
    await expect.poll(script, { timeout: 4000 }).toContain('the second');
    rmSync(join(root, 'docs/cup.js'));
    await expect.poll(script, { timeout: 4000 }).toContain('the first');
  });

  it('shows sources beside the folder, and files that they link to', async () => {
    const edit = 'https://github.com/a/b/edit/main/docs/:path';
    const root = folder({
      'site/press.config.js': settings({ sources: [{ from: '../b/docs', at: '/', edit }] }),
      'b/docs/index.md': '# A\n\n[x](../X.md)',
    });
    const said: string[] = [];
    const server = await dev(join(root, 'site'), { ...place, print: (t) => said.push(t), error: (t) => said.push(t) });
    running.push(server);
    const body = async () => (await ask(server.urls[0]!, '/')).body;
    expect(await body()).toContain('index.md:3 there is no "../X.md"');
    writeFileSync(join(root, 'b/X.md'), '');
    await expect.poll(body, { timeout: 4000 }).toContain('blob/main/X.md');
    writeFileSync(join(root, 'b/docs/index.md'), '# Changed');
    await expect.poll(body, { timeout: 4000 }).toContain('<h1 id="changed">Changed</h1>');
  });

  it('follows a source that is in the output folder', async () => {
    const config = settings({ sources: [{ from: 'dist/api', at: '/' }] });
    const { shows, write } = await start(folder({ 'press.config.js': config, 'dist/api/index.md': '# A' }));
    await shows('/', '>A</h1>');
    write('dist/api/index.md', '# Bee');
    await shows('/', '>Bee</h1>');
  });

  it('draws again when a guide goes away in the middle', async () => {
    const root = folder({ 'docs/a.md': '# A', 'docs/b.md': '# B' });
    const { shows, write, said } = await start(root);
    const file = join(root, 'docs/b.md');
    const { readFileSync: read } = fs;
    let gone = false;
    fs.readFileSync = ((...args: Parameters<typeof read>) => {
      if (args[0] === file && !gone) {
        gone = true;
        rmSync(file);
      }
      return read(...args);
    }) as typeof read;
    syncBuiltinESMExports();
    write('docs/a.md', '# New');
    await shows('/a/', '>New</h1>');
    fs.readFileSync = read;
    syncBuiltinESMExports();
    expect(gone).toBe(true);
    expect(said).toEqual([]);
  });

  it('names a file that it may not read, as seen from the settings', async () => {
    const root = folder({ 'docs/a.md': '# A' });
    chmodSync(join(root, 'docs/a.md'), 0);
    const { said } = await start(root);
    expect(said).toEqual(['! @brishstack/press: "docs/a.md" cannot be used: permission denied']);
  });

  it('starts with a mistake, tells it escaped, and goes on when it is gone', async () => {
    const root = folder({ 'docs/index.md': '# A\n\n[x](%3Cimg%20src=x%3E.md)' });
    const { said, get, shows, write } = await start(root);
    const { status, body } = await get('/any/where');
    expect(status).toBe(500);
    expect(body).toContain('docs/index.md:3 there is no "&lt;img src=x&gt;.md"');
    expect(body).not.toContain('<img');
    expect(said).toEqual([`! @brishstack/press: 1 problem\n  docs/index.md:3 there is no "<img src=x>.md"`]);
    write('docs/index.md', '# Good');
    await shows('/', 'Good');
    expect(said[1]).toBe('The problem is solved.');
  });

  it.each([
    ['export default {', 'press.config.ts could not be read'],
    [`export default {};\n\nthrow new Error('no\\x1b[31m tea');`, 'press.config.ts could not be read: no tea'],
    ['export default { titel: 1 };', 'press.config.ts: there is no setting "titel"'],
    [
      `export default {\n  parts: {\n    Side: ({ nope }) => nope.x,\n  },\n};`,
      `press.config.ts: "parts.Side": Cannot read properties of undefined (reading 'x')`,
    ],
    [`export default { parts: { Side: () => undefined } };`, '"parts.Side" must give something to draw'],
  ])('lives on with the settings %j', async (text, message) => {
    const root = folder({ 'docs/index.md': '# A', 'press.config.ts': text });
    const { shows, write } = await start(root);
    await shows('/', message, 500);
    write('press.config.ts', `export default { title: 'Good' };`);
    await shows('/', 'A · Good');
    write('press.config.ts', text);
    await shows('/', message, 500);
  });

  it('lives on without its guides, and with many changes at once', async () => {
    const root = folder({ 'docs/index.md': '# A' });
    const { shows, write } = await start(root);
    rmSync(join(root, 'docs'), { recursive: true });
    await shows('/', 'there is no folder "docs"', 500);
    mkdirSync(join(root, 'docs'));
    await shows('/', 'there is no guide in docs', 500);
    for (let at = 0; at <= 50; at++) {
      write('docs/index.md', `# Number ${at}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await shows('/', 'Number 50</h1>');
  });
});

describe('what is kept from the last drawing', () => {
  /** Draws as `bspress dev` does, but only when asked. */
  async function drawing(files: Record<string, string>) {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
    const root = folder({ ...files, 'press.config.js': settings({ languages }) });
    const draw = await createDrawing(await readConfig(root), join(root, 'dist'));
    return async (path: string, changed: Record<string, string> = {}) => {
      for (const [name, text] of Object.entries(changed)) writeFileSync(join(root, name), text);
      const file = (await draw()).files.get(path)!;
      return 'text' in file ? file.text : '';
    };
  }

  it('is drawn again when only the page in another language changed', async () => {
    const page = await drawing({ 'docs/a.md': '# A\n\n## One', 'docs/bn/a.md': '# A\n\n## One' });
    expect(await page('a/index.html')).toContain('data-same');
    expect(await page('a/index.html', { 'docs/bn/a.md': '# A\n\n## Two' })).not.toContain('data-same');
  });

  it('is drawn again in its own words when a translation has the text of the original', async () => {
    const text = '# A\n\n> [!NOTE]\n> x';
    const page = await drawing({ 'docs/a.md': text, 'docs/bn/b.md': '' });
    expect(await page('bn/a/index.html')).toContain('class="note-title">Note<');
    expect(await page('bn/a/index.html', { 'docs/bn/a.md': text })).toContain('class="note-title">মনে রাখুন<');
  });
});

describe('two saves close together', () => {
  // Another process: drawing holds this one up, and the second save must not wait for it.
  const saveTwice = (file: string, half: string, whole: string, guide = '') =>
    execFile(process.execPath, [
      '-e',
      `const [, file, half, whole, guide] = process.argv, fs = require('fs');
      fs.writeFileSync(file, half);
      const wait = (time) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, time);
      wait(60);
      fs.writeFileSync(file, whole);
      if (guide) wait(15), fs.writeFileSync(guide, '# Another');`,
      ...[file, half, whole, guide],
    ]);

  it.each([
    ['docs/p0.md', (text: string) => `# ${text}`, '<h1', ''],
    ['press.config.js', (text: string) => settings({ title: text }), '<title', ''],
    ['lib/name.js', (text: string) => `export const title = '${text}';`, '<title', ''],
    // A guide right after it, as with "save all" or another branch of git.
    ['press.config.js', (text: string) => settings({ title: text }), '<title', 'docs/p1.md'],
  ])(
    'show the second one of %s',
    async (name, make, tag, guide) => {
      const config = name === 'lib/name.js' ? `export { default } from './lib/site.js';` : settings({ title: 'Tea' });
      const root = folder({
        ...Object.fromEntries(Array.from({ length: 150 }, (_, at) => [`docs/p${at}.md`, `# Page ${at}\n\nText.`])),
        'press.config.js': config,
        'lib/name.js': `export const title = 'Tea';`,
        'lib/site.js': `import { title } from './name.js';\nexport default { title };`,
      });
      const { get } = await start(root);
      const lost: number[] = [];
      for (let at = 0; at < 12; at++) {
        saveTwice(join(root, name), make(`Half ${at}.`), make(`Whole ${at}.`), guide && join(root, guide));
        const shown = async () => {
          const { body } = await get('/p0/');
          return body.slice(body.indexOf(tag)).includes(`Whole ${at}.`);
        };
        await expect
          .poll(shown, { timeout: 5000 })
          .toBe(true)
          .catch(() => lost.push(at));
        await wait(250);
      }
      expect(lost).toEqual([]);
    },
    // All of them lost, which is what it must say then.
    90_000,
  );
});

/** Every way to ask for a file that is not of the site. */
const outside = (root: string, base: string) =>
  [
    ...['press.config.js', '.env', 'package.json', 'node_modules/x/index.js', 'docs/index.md', 'notes.txt', 'notes.md'],
    ...['.hidden.md', '.hidden/', '.git/config', '.bspress', 'link.txt', 'link/secret.txt', 'secret/'],
    ...['../.env', '%2e%2e/.env', '..%2f.env', '..%5c.env', '%252e%252e/.env', './../.env', 'start/../../.env'],
    ...['assets/../../.env', '....//.env', '/.env', '%00', '.env%00.html', '.env?raw', '.env?import', '.env?url'],
    ...[`@fs${root}/.env`, `@fs/${root}/.env`, `@fs${root}/.env?raw??`, '@fs/etc/hosts', '@id/x', '@vite/env'],
    ...['__open-in-editor?file=.env', 'src/dev/index.ts', 'index.ts', root],
  ].flatMap((path) => [base + path, `/${path}`]);
const secret = {
  ...{ '.env': 'SECRET', '.git/config': 'SECRET', 'secret.txt': 'SECRET', 'package.json': '{"x":"SECRET"}' },
  ...{ 'node_modules/x/index.js': 'SECRET', 'docs/notes.txt': 'SECRET', 'docs/.hidden.md': '# SECRET' },
  ...{ 'other/secret.txt': 'SECRET', 'docs/node_modules/y/a.md': '# SECRET' },
};

describe('what is not of the site', () => {
  it.each(['dev', 'preview'])('is never sent by %s', async (command) => {
    const base = '/tea/';
    const root = folder({ ...secret, 'docs/index.md': '# A', 'press.config.js': `// SECRET\n${settings({ base })}` });
    symlinkSync(join(root, 'secret.txt'), join(root, 'docs/link.txt'));
    symlinkSync(join(root, 'other'), join(root, 'docs/link'));
    let server: Served;
    if (command === 'dev') server = (await start(root)).server;
    else {
      await build(root);
      symlinkSync(join(root, 'secret.txt'), join(root, 'dist/link.txt'));
      symlinkSync(join(root, 'other'), join(root, 'dist/link'));
      writeFileSync(join(root, 'dist/.env'), 'SECRET');
      server = await preview(root, 'dist', place);
      running.push(server);
    }
    for (const path of outside(root, base)) {
      const { status, body } = await ask(server.urls[0]!, path);
      expect(body, path).not.toMatch(/SECRET|localhost\s/);
      expect(status, path).toBeGreaterThanOrEqual(400);
    }
    const [{ status }, other] = await Promise.all([
      ask(server.urls[0]!, base, { headers: { host: 'localhost:1' } }),
      ask(server.urls[0]!, base, { headers: { host: 'evil.example' } }),
    ]);
    expect(status).toBe(200);
    expect(other).toMatchObject({ status: 403, body: expect.not.stringContaining('<h1') });
  });

  it('cannot come in as a picture', async () => {
    const root = folder({ 'docs/index.md': '![x](x.svg)', 'x.svg': '<svg width="1" height="1">SECRET</svg>' });
    symlinkSync(join(root, 'x.svg'), join(root, 'docs/x.svg'));
    const message = 'docs/index.md:1 "x.svg" is a symbolic link that leads out of the folder of its guides';
    const { get } = await start(root);
    expect((await get('/')).body).toContain(message);
    expect((await get('/x.svg')).body).not.toContain('SECRET');
    await expect(build(root)).rejects.toThrow(message);
  });

  it('is not told to a page of another site', async () => {
    const { server } = await start(folder({ 'docs/index.md': '# A' }));
    const { port } = new URL(server.urls[0]!);
    const connect = (headers: Record<string, string>) =>
      new Promise<string>((resolve) => {
        const upgrade = {
          ...{ connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-protocol': 'vite-hmr' },
          ...{ 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
        };
        const asked = request({ port, host: 'localhost', headers: { ...upgrade, ...headers } });
        asked.on('upgrade', (_, socket) => resolve(socket.destroy() && 'open'));
        asked.on('response', (response) => resolve(response.resume() && 'refused'));
        asked.on('error', () => resolve('refused')).end();
      });
    expect(await connect({})).toBe('open');
    expect(await connect({ origin: 'https://evil.example' })).toBe('refused');
    expect(await connect({ host: 'evil.example' })).toBe('refused');
  });

  it('is only for this computer', async () => {
    const { server } = await start(folder({ 'docs/index.md': '# A' }));
    expect(server.urls).toHaveLength(1);
    const { networkInterfaces } = await import('node:os');
    const own = Object.values(networkInterfaces())
      .flat()
      .find((each) => each && !each.internal && each.family === 'IPv4')?.address;
    if (own) await expect(ask(server.urls[0]!.replace('localhost', own), '/')).rejects.toThrow('ECONNREFUSED');
  });
});

it('a failure of a server tells nothing about it', async () => {
  const answer = guard(() => {
    throw new Error('SECRET');
  });
  const server = createServer((request, response) => void answer(request, response, () => {})).listen(0, 'localhost');
  await once(server, 'listening');
  try {
    const { port } = server.address() as AddressInfo;
    const plain = { status: 500, type: 'text/plain; charset=utf-8', body: 'Something went wrong' };
    expect(await ask(`http://localhost:${port}`, '/')).toMatchObject(plain);
  } finally {
    server.close();
  }
});

describe('bspress preview', () => {
  it('serves the folder as it is, and a new build at once', async () => {
    const root = folder({
      'docs/index.md': '# A\n\n![p](p.png)',
      'docs/p.png': png(1, 1),
      'press.config.js': settings({ base: '/x', moved: { '/old': '/' } }),
    });
    await build(root, 'site');
    writeFileSync(join(root, 'site/robots.txt'), 'mine');
    const server = await preview(root, 'site', place);
    running.push(server);
    const get = (path: string) => ask(server.urls[0]!, path);
    const { status, type, body } = await get('/x/');
    expect([status, type, body]).toEqual([
      200,
      'text/html; charset=utf-8',
      readFileSync(join(root, 'site/index.html'), 'utf8'),
    ]);
    expect(await get('/x/p.png')).toMatchObject({ status: 200, type: 'image/png' });
    expect(await get('/x/robots.txt')).toMatchObject({ status: 200, type: 'text/plain; charset=utf-8', body: 'mine' });
    expect(await get('/x/old')).toMatchObject({ status: 301, location: '/x/old/' });
    const missing = { status: 404, body: readFileSync(join(root, 'site/404.html'), 'utf8') };
    for (const path of ['/x/nope', '/']) expect(await get(path)).toMatchObject(missing);
    writeFileSync(join(root, 'docs/index.md'), '# New');
    await build(root, 'site');
    expect((await get('/x/')).body).toContain('New');
    rmSync(join(root, 'site'), { recursive: true });
    expect(await get('/x/')).toMatchObject({ status: 404, body: 'Not found' });
  });

  it('sends a picture of a hidden folder, as the list of the build names it', async () => {
    const root = folder({
      'docs/index.md': '![p](.shots/p.png)',
      'docs/.shots/p.png': png(1, 1),
      'secret.txt': 'SECRET',
    });
    await build(root);
    const server = await preview(root, 'dist', place);
    running.push(server);
    const get = (path: string) => ask(server.urls[0]!, path);
    expect(await get('/.shots/p.png')).toMatchObject({ status: 200, type: 'image/png' });
    expect(await get('/.bspress')).toMatchObject({ status: 404 });
    // Anyone can write in that list.
    symlinkSync(root, join(root, 'dist/.out'));
    symlinkSync(join(root, 'secret.txt'), join(root, 'dist/.one'));
    const names = ['.out/secret.txt', '.one', '../secret.txt', '.shots/../../secret.txt', join(root, 'secret.txt')];
    writeFileSync(join(root, 'dist/.bspress'), JSON.stringify({ files: [...names, '.bspress', '.shots/p.png', '\0'] }));
    for (const name of [...names, '.bspress']) {
      expect(await get(`/${name}`), name).toMatchObject({ status: 404, body: expect.not.stringContaining('SECRET') });
      expect(await get(`/${encodeURIComponent(name)}`), name).toMatchObject({ status: 404 });
    }
    expect(await get('/.shots/p.png')).toMatchObject({ status: 200 });
  });

  it('has nothing to send while the folder cannot be read', async () => {
    const root = folder({ 'docs/index.md': '# A', 'docs/b/c.md': '# C' });
    await build(root);
    const server = await preview(root, 'dist', place);
    running.push(server);
    chmodSync(join(root, 'dist/b'), 0);
    expect(await ask(server.urls[0]!, '/')).toMatchObject({ status: 200 });
    chmodSync(join(root, 'dist/b'), 0o755);
    rmSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist'), '');
    expect(await ask(server.urls[0]!, '/')).toMatchObject({ status: 404, body: 'Not found' });
  });

  it('says when nothing is built', async () => {
    const root = folder({ 'docs/index.md': '# A', 'dist/x.html': '' });
    for (const out of ['dist', 'nope', '.'])
      await expect(preview(root, out, place)).rejects.toThrow(
        `there is no site in "${out}" yet. Make it with: bspress build`,
      );
  });
});
