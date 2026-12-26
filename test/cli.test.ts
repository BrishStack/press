import { once } from 'node:events';
import { chmodSync, existsSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { cannotListen } from '../src/dev/port.js';
import { runCli } from '../src/cli.js';
import { explain } from '../src/fail.js';
import { version } from '../src/index.js';
import { folder, settings } from './folder.js';

vi.setConfig({ testTimeout: 20_000 });

async function run(cwd: string, ...args: string[]) {
  const lines: string[] = [];
  const code = await runCli(args, {
    cwd,
    print: (text) => lines.push(text),
    error: (text) => lines.push(`! ${text}`),
  });
  // One that goes on is not needed longer.
  if (typeof code !== 'number') await code.close();
  return { code, text: lines.join('\n') };
}

describe('bspress', () => {
  it('builds', async () => {
    const root = folder({ 'docs/index.md': '# A' });
    expect(await run(root, 'build')).toEqual({
      code: 0,
      text: expect.stringMatching(
        /^Built 1 page in dist \(\d+\.\d s\)\n.*: default-src 'self'; script-src 'self'( 'sha256-[\w+/]{43}='){2}$/,
      ),
    });
    expect(await run(root, 'build', '--out', 'site')).toMatchObject({ code: 0 });
    expect(existsSync(join(root, 'site/index.html'))).toBe(true);
  });

  it('says what went wrong', async () => {
    const root = folder({ 'docs/index.md': '[a](b.md)' });
    expect(await run(root, 'build')).toEqual({
      code: 1,
      text: '! @brishstack/press: 1 problem\n  docs/index.md:1 there is no "b.md"',
    });
    expect(await run(root, 'biuld')).toMatchObject({
      code: 1,
      text: expect.stringContaining('! There is no command "biuld"'),
    });
    expect(await run(root, 'build', '--ouut', 'x')).toMatchObject({ code: 1, text: expect.stringContaining('--ouut') });
    expect(await run(root, 'build', 'x')).toMatchObject({ code: 1 });
    expect(await run(root, 'build', '--out', '')).toMatchObject({ code: 1, text: expect.stringContaining('--out') });
    expect(await run(root, 'build', '--port', '1')).toMatchObject({
      code: 1,
      text: expect.stringContaining('! "build" has no --port'),
    });
    for (const port of ['x', '-1', '65536', '', '1e3', '0x50'])
      expect(await run(root, 'dev', `--port=${port}`), port).toMatchObject({
        code: 1,
        text: '! --port needs a number up to 65535',
      });
    expect(await run(root, 'dev', '--host=')).toMatchObject({
      code: 1,
      text: expect.stringContaining('! --host needs'),
    });
  });

  it('says what to change when it cannot listen', async () => {
    const root = folder({ 'docs/index.md': '# A' });
    await run(root, 'build');
    // An address that this computer does not have.
    for (const command of ['dev', 'preview'])
      expect(await run(root, command, '--host', '192.0.2.1')).toEqual({
        code: 1,
        text: '! @brishstack/press: "192.0.2.1" is not an address of this computer. Give another one with --host',
      });
    // Not every computer has these.
    const told = (code: string) => () =>
      cannotListen(Object.assign(new Error(code), { code }), { port: 80, host: 'tea' });
    expect(told('EACCES')).toThrow('port 80 is not allowed here. Give another one with --port, such as 5173');
    for (const code of ['ENOTFOUND', 'EAI_AGAIN'])
      expect(told(code)).toThrow('there is no address "tea". Give another one with --host');
    expect(told('EMFILE')).toThrow(/^EMFILE$/);
  });

  it('checks, and builds only what the check finds right', async () => {
    const guide = (type: string) => `# A\n\n\`\`\`ts\nconst a: ${type} = 1;\n\`\`\`\n`;
    const root = folder({ 'docs/index.md': guide('string') });
    const text = "! @brishstack/press: 1 problem\n  docs/index.md:4 Type 'number' is not assignable to type 'string'.";
    expect(await run(root, 'check')).toEqual({ code: 1, text });
    expect(await run(root, 'build', '--check')).toEqual({ code: 1, text });
    expect(existsSync(join(root, 'dist'))).toBe(false);
    expect(await run(root, 'build')).toMatchObject({ code: 0 });
    writeFileSync(join(root, 'docs/index.md'), guide('number'));
    expect(await run(root, 'check')).toEqual({
      code: 0,
      text: expect.stringMatching(/^Checked 1 page and 1 example: no problems \(\d+\.\d s\)$/),
    });
    expect(await run(root, 'build', '--check')).toMatchObject({ code: 0 });
    expect(await run(root, 'check', '--check')).toMatchObject({ code: 1 });
  });

  it('says plainly what the computer refuses', () => {
    const error = (message: string, more: object) => Object.assign(new Error(message), more);
    // A full disk names no file, and what deletes one has a message of another form.
    const full = error('ENOSPC: no space left on device, write', { code: 'ENOSPC', syscall: 'write' });
    expect(explain(full, '/a')).toBe('@brishstack/press: no space left on device');
    const shut = error("EACCES, Permission denied: '/a/b'", { code: 'EACCES', path: '/a/b' });
    expect(explain(shut, '/a')).toBe('@brishstack/press: "b" cannot be used: permission denied');
    const message = 'connect ECONNREFUSED 127.0.0.1:9';
    expect(explain(error(message, { code: 'ECONNREFUSED', syscall: 'connect' }), '/a')).toBe(message);
  });

  it('helps', async () => {
    for (const args of [[], ['--help'], ['build', '-h']])
      expect(await run('.', ...args)).toMatchObject({ code: 0, text: expect.stringContaining('bspress build') });
  });

  it('shows the site, and the one that was built', async () => {
    const root = folder({ 'docs/index.md': '# A', 'press.config.js': settings({ base: '/x' }) });
    expect(await run(root, 'preview')).toEqual({
      code: 1,
      text: '! @brishstack/press: there is no site in "dist" yet. Make it with: bspress build',
    });
    await run(root, 'build');
    for (const command of ['dev', 'preview'])
      expect((await run(root, command, '--port', '0')).text).toMatch(
        /^The site is at http:\/\/localhost:\d+\/x\/\nCtrl\+C ends it\.$/,
      );
  });

  it('takes the next free port, and says so', async () => {
    const taken = createServer().listen(0, 'localhost');
    await once(taken, 'listening');
    const { port } = taken.address() as AddressInfo;
    try {
      const { text } = await run(folder({ 'docs/index.md': '# A' }), 'dev', '--port', String(port));
      expect(text).toContain(`Port ${port} is taken, so this is the next free one.\nThe site is at http://localhost:`);
      expect(text).not.toContain(`localhost:${port}/`);
    } finally {
      taken.close();
    }
  });
});

/** A server on one address of this computer only, or nothing when it has no such address. */
async function occupy(host: string, port = 0) {
  const server = createServer((socket) => socket.end()).listen(port, host);
  return (await Promise.race([once(server, 'listening'), once(server, 'error').catch(() => ['no'])])).length
    ? undefined
    : server;
}

describe('a port that another program has on one address only', () => {
  it.each([
    ['dev', '127.0.0.1', 'localhost'],
    ['dev', '::1', 'localhost'],
    ['preview', '127.0.0.1', 'localhost'],
    ['preview', '::1', 'localhost'],
    ['dev', '127.0.0.1', '0.0.0.0'],
    ['dev', '127.0.0.1', '::'],
  ])('is taken: %s, with %s taken, on %s', async (command, address, host) => {
    const other = await occupy(address);
    if (!other) return;
    const { port } = other.address() as AddressInfo;
    // The next one is not free either.
    const next = await occupy(address === '::1' ? '127.0.0.1' : '::1', port + 1);
    try {
      const root = folder({ 'docs/index.md': '# A' });
      await run(root, 'build');
      const { text } = await run(root, command, '--port', String(port), '--host', host);
      expect(text).toContain(`Port ${port} is taken, so this is the next free one.\nThe site is at http://localhost:`);
      for (const taken of next ? [port, port + 1] : [port]) expect(text).not.toContain(`localhost:${taken}/`);
    } finally {
      other.close();
      next?.close();
    }
  });

  it('is told when it was the last one', async () => {
    const last = await occupy('127.0.0.1', 65_535);
    try {
      const { code, text } = await run(folder({ 'docs/index.md': '# A' }), 'dev', '--port', '65535');
      expect(code).toBe(1);
      expect(text).toContain('no port from 65535 on is free');
    } finally {
      last?.close();
    }
  });
});

describe('bspress init', () => {
  const made = ['docs/first-guide.md', 'docs/index.md', 'package.json', 'press.config.ts'];
  const files = (root: string) =>
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
      .sort();

  it('makes a site that builds, and says how to go on', async () => {
    const root = folder();
    expect(await run(root, 'init')).toEqual({
      code: 0,
      text: 'Made press.config.ts, docs/index.md, docs/first-guide.md, package.json\nNext:\n  npm install\n  npx bspress dev',
    });
    expect(files(root)).toEqual(made);
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))).toMatchObject({
      private: true,
      devDependencies: { '@brishstack/press': `^${version}`, vite: expect.any(String) },
    });
    // The settings import the package, which is not installed there.
    symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(root, 'node_modules'));
    writeFileSync(
      join(root, 'press.config.ts'),
      readFileSync(join(root, 'press.config.ts'), 'utf8').replace(
        '@brishstack/press',
        fileURLToPath(new URL('../src/config/define.ts', import.meta.url)),
      ),
    );
    expect(await run(root, 'build')).toMatchObject({ code: 0, text: expect.stringContaining('Built 2 pages') });
  });

  it.each([
    ['{"name":"tea"}', '  npm install --save-dev @brishstack/press vite\n  npx bspress dev'],
    ['{"devDependencies":{"@brishstack/press":"*"}}', 'Next:\n  npx bspress dev'],
  ])('leaves package.json as it is: %s', async (text, next) => {
    const root = folder({ 'package.json': text, 'src/a.ts': '' });
    expect(await run(root, 'init')).toMatchObject({ code: 0, text: expect.stringContaining(next) });
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(text);
    expect(files(root)).toEqual([...made, 'src/a.ts'].sort());
  });

  it.each(['docs/mine.md', 'docs', 'press.config.ts', 'press.config.js', 'press.config.mjs'])(
    'changes nothing when %s is there',
    async (name) => {
      const root = folder({ [name]: 'mine' });
      const there = name.split('/')[0];
      expect(await run(root, 'init')).toEqual({
        code: 1,
        text: `! @brishstack/press: "${there}" is here already, so this folder may have a site. Nothing was changed`,
      });
      expect(files(root)).toEqual([name]);
      expect(readFileSync(join(root, name), 'utf8')).toBe('mine');
    },
  );

  it('says so when it may not write', async () => {
    const root = folder();
    chmodSync(root, 0o555);
    expect(await run(root, 'init')).toEqual({
      code: 1,
      text: '! @brishstack/press: "docs" cannot be used: permission denied',
    });
    chmodSync(root, 0o755);
  });

  it('writes nothing through a link that leads nowhere', async () => {
    for (const name of ['docs', 'press.config.ts']) {
      const root = folder();
      symlinkSync('elsewhere', join(root, name));
      expect(await run(root, 'init')).toMatchObject({ code: 1 });
      expect(files(root)).toEqual([name]);
    }
  });
});
