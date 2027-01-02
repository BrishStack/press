import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { build } from '../src/build/index.js';
import { type Files, openOutput, writeFiles } from '../src/build/write.js';
import { readConfig } from '../src/config/index.js';
import { folder, png, settings } from './folder.js';

// Whole sites, which takes a busy computer long.
vi.setConfig({ testTimeout: 20_000 });

const files = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    // The names of these change with what is in them.
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .replace(/(assets\/search-\w+)-\w+/, '$1')
        .replace(/(assets\/share)-\w+/, '$1-…'),
    )
    .sort();
const page = (root: string, file: string) => readFileSync(join(root, 'dist', file), 'utf8');

describe('the sample site', () => {
  it('is the same as the saved files', async () => {
    const site = fileURLToPath(new URL('site', import.meta.url));
    const out = join(folder(), 'out');
    await build(site, out);
    // The style and the script are small on purpose, and nobody can read them.
    const isPage = (file: string) => /^\.bspress$|\.(?:html|md|txt|xml)$/.test(file);
    // The Arabic pages that nobody translated are as the Bangla ones.
    const isRead = (file: string) => isPage(file) && !isLive(file) && !/^ar\/[st]/.test(file);
    const isLive = (file: string) => file.startsWith('assets/live/');
    const made = files(out);
    // Each tag of the theme on a line of its own, so that a change can be read.
    for (const file of made.filter(isRead))
      await expect(
        readFileSync(join(out, file), 'utf8')
          .replaceAll('><', '>\n<')
          // These change with the packages that the examples use.
          .replace(/ {2}"assets\/(?:live\/|search-).*\n/g, '')
          .replace(/^( {2}".*": )"[\da-f]{40}"/gm, '$1"…"')
          .replace(/(assets\/(?:live\/example|search-\w+)-)[\w-]+/g, '$1…')
          .replace(/(\?v=)\w+/g, '$1…'),
      ).toMatchFileSnapshot(`site/expected/${file}`);
    expect(made.filter(isRead)).toEqual(files(join(site, 'expected')));
    expect(made.filter((file) => !isPage(file) && !isLive(file))).toEqual([
      ...['assets/live.css', 'assets/live.js', 'assets/press.css', 'assets/press.js'],
      ...['ar', 'bn', 'en'].map((name) => `assets/search-${name}.js`),
      ...['assets/share-….png', 'tea/leaf.png'],
    ]);
  });
});

describe('a page', () => {
  it('escapes what comes from a guide or the settings', async () => {
    const root = folder({
      'docs/index.md': '---\ntitle: "</title><b>"\ndescription: "\\"><b>"\n---\nHi',
      'press.config.js': settings({ title: '<i>&' }),
    });
    await build(root);
    const html = page(root, 'index.html');
    expect(html).toContain('<title>&lt;/title&gt;&lt;b&gt; · &lt;i&gt;&amp;</title>');
    expect(html).toContain('<meta name="description" content="&quot;&gt;&lt;b&gt;">');
    // A page always has a first heading.
    expect(html).toContain('<h1>&lt;/title&gt;&lt;b&gt;</h1>');
  });

  it('has its language and its direction', async () => {
    const root = folder({
      'docs/index.md': '# A',
      'docs/ar/index.md': '# أ',
      'press.config.js': settings({ languages: { bn: { name: 'বাংলা' }, ar: { name: 'العربية', from: 'ar' } } }),
    });
    await build(root);
    expect(page(root, 'index.html')).toContain('<html lang="bn" dir="ltr" data-spaced>');
    expect(page(root, 'ar/index.html')).toContain('<html lang="ar" dir="rtl" data-spaced>');
  });

  it('is made from an empty guide, and from one with Windows line ends', async () => {
    const root = folder({ 'docs/a.md': '', 'docs/b.md': '# B\r\n\r\nOne\r\ntwo\r\n\r\n```js\r\na\r\nb\r\n```\r\n' });
    await build(root);
    expect(page(root, 'a/index.html')).toContain('<h1>A</h1>');
    expect(page(root, 'b/index.html')).not.toContain('\r');
  });

  it('stands under its name, whatever that is', async () => {
    const names = ['a b', '100%', 'c#d?', 'বই', '%2e%2e', '..x'.slice(1)].filter((name) => !name.startsWith('.'));
    const root = folder(Object.fromEntries(names.map((name) => [`docs/${name}.md`, '# A'])));
    await build(root);
    for (const name of names)
      expect(existsSync(join(root, 'dist', name.normalize('NFC'), 'index.html')), name).toBe(true);
  });
});

describe('the search', () => {
  /** The data that a page loads. */
  const words = async (root: string, file: string) => {
    const [, path = ''] = / data-search="\/x\/([^"]+)"/.exec(page(root, file))!;
    return { path, data: (await import(join(root, 'dist', path))).default };
  };

  it('has the guides in the language of the page, below the base', async () => {
    const root = folder({
      'docs/index.md': '# Tea\n\n</script> `{x}`',
      'docs/bn/a b.md': '# চা\n\n## গরম\n\nপানি',
      'press.config.js': settings({
        base: '/x',
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' }, de: { name: 'Deutsch', from: 'docs' } },
      }),
      'docs/docs/.keep': '',
    });
    await build(root);
    expect((await words(root, 'index.html')).data).toEqual([['Tea', '/x/', [['', '', '</script> {x}', '']]]]);
    const bangla = [
      [
        'চা',
        '/x/bn/a%20b/',
        [
          ['', '', '', ''],
          ['গরম', 'গরম', 'পানি', ''],
        ],
      ],
    ];
    // Also the one that nobody has translated.
    const all = [['Tea', '/x/bn/', [['', '', '</script> {x}', '']], 'en'], ...bangla];
    expect((await words(root, 'bn/a b/index.html')).data).toEqual(all);
    expect((await words(root, 'bn/index.html')).data).toEqual(all);
    expect((await words(root, '404.html')).path).toMatch(/^assets\/search-en-/);
    // No guide is in German, so no page asks for it.
    expect(files(join(root, 'dist')).filter((file) => file.includes('-de'))).toEqual([]);
  });

  it('gets a new name for new words, and the old one goes', async () => {
    const root = folder({ 'docs/index.md': '# A', 'press.config.js': settings({ base: '/x' }) });
    await build(root);
    const { path } = await words(root, 'index.html');
    await build(root);
    expect((await words(root, 'index.html')).path).toBe(path);
    writeFileSync(join(root, 'docs/index.md'), '# B');
    await build(root);
    expect((await words(root, 'index.html')).path).not.toBe(path);
    expect(existsSync(join(root, 'dist', path))).toBe(false);
  });
});

describe('problems', () => {
  it('know their line, also after links, code and comments over several lines', async () => {
    const root = folder({
      'docs/index.md': `# A

[a](#a
"title") \`code
code\` <!-- one
two --> [b](1.md)
![c
c](2.png) and
[d](3.md)

<!--

[no](4.md)

-->

[e](5.md)`,
    });
    await expect(build(root)).rejects.toThrow(`4 problems
  docs/index.md:6 there is no "1.md"
  docs/index.md:7 there is no picture "2.png"
  docs/index.md:9 there is no "3.md"
  docs/index.md:17 there is no "5.md"`);
  });

  it('are all told, with file and line, and nothing is written', async () => {
    const root = folder({
      'docs/index.md': '# A\n\none\n[x](nope.md) and\n[y](#nope)\n\n| a |\n| - |\n| [z](no.md) |\n',
      'docs/b.md': '---\ntitle: B\n---\n\n![p](no.png)\n\n> [!NOTE]\n> [q](no.md)\n\n```js mark=9\n```',
    });
    await expect(build(root)).rejects.toThrow(
      `@brishstack/press: 6 problems
  docs/index.md:4 there is no "nope.md"
  docs/index.md:5 there is no section "#nope" in docs/index.md
  docs/index.md:9 there is no "no.md"
  docs/b.md:5 there is no picture "no.png"
  docs/b.md:8 there is no "no.md"
  docs/b.md:10 "mark=9" names a line that is not there`,
    );
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('are told when there is no guide', async () => {
    await expect(build(folder({ 'docs/a.txt': '' }))).rejects.toThrow('there is no guide in docs');
  });
});

describe('addresses that moved', () => {
  const site = (moved: Record<string, string>) =>
    folder({
      'docs/index.md': '# A',
      'docs/new.md': '# New & good\n\n## One',
      'press.config.js': settings({ base: '/x', moved }),
    });

  it('lead to the new one', async () => {
    const root = site({ '/old': '/new#one', '/a b/c/': '/', '/gone': 'https://x.y/?a&b' });
    await build(root);
    expect(page(root, 'old/index.html')).toContain('<meta http-equiv="refresh" content="0; url=/x/new/#one">');
    expect(page(root, 'old/index.html')).toContain('<a href="/x/new/#one">New &amp; good</a>');
    expect(page(root, 'a b/c/index.html')).toContain('url=/x/"');
    expect(page(root, 'gone/index.html')).toContain('url=https://x.y/?a&amp;b"');
  });

  it.each([
    [{ '/old': '/nope' }, '"moved./old": there is no page at /nope'],
    [{ '/old': '/new#two' }, '"moved./old": there is no section "#two"'],
    [{ '/new': '/' }, '"moved./new": docs/new.md is at that address'],
    [{ '/old': '/new', '/OLD/': '/' }, '"moved./OLD/": this address is there twice'],
  ])('cannot be %j', async (moved, message) => {
    await expect(build(site(moved as Record<string, string>))).rejects.toThrow(message);
  });

  it('say so in the words of the page that they lead to', async () => {
    const root = folder({
      'docs/a.md': '',
      'docs/bn/a.md': '',
      'press.config.js': settings({
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn', texts: { moved: 'Gone to' } } },
        moved: { '/old': '/bn/a' },
      }),
    });
    await build(root);
    expect(page(root, 'old/index.html')).toContain('<h1>Gone to</h1>');
  });

  it('cannot take the place of a first page that press makes', async () => {
    const root = folder({
      'docs/a.md': '',
      'docs/bn/a.md': '',
      'press.config.js': settings({
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
        moved: { '/BN': '/a' },
      }),
    });
    await expect(build(root)).rejects.toThrow('press.config.js "moved./BN": the first page of বাংলা is at that address');
  });
});

describe('the output folder', () => {
  const guides = { 'docs/index.md': '# A', 'docs/b.md': '# B', 'docs/p.png': png(1, 1) };
  const scripts = ['assets/press.js', 'assets/search-en.js'];
  const made = ['.bspress', '404.html', 'assets/press.css', ...scripts, 'index.html', 'index.md', 'llms.txt'];
  const b = ['b/index.html', 'b/index.md'];

  it('loses only what an earlier build made', async () => {
    const root = folder({ ...guides, 'docs/c/d.md': '# D', 'docs/index.md': '# A\n\n![p](p.png)' });
    await build(root);
    const mine = ['CNAME', 'b/notes.txt', 'mine/x.txt', '.git/HEAD'];
    for (const name of mine) {
      mkdirSync(dirname(join(root, 'dist', name)), { recursive: true });
      writeFileSync(join(root, 'dist', name), 'mine');
    }
    symlinkSync(join(root, 'docs/index.md'), join(root, 'dist/link'));
    for (const name of ['b.md', 'c/d.md', 'p.png']) rmSync(join(root, 'docs', name));
    writeFileSync(join(root, 'docs/index.md'), '# New');
    await build(root);
    expect(files(join(root, 'dist'))).toEqual([...made, ...mine].sort());
    expect(readdirSync(join(root, 'dist'))).not.toContain('c');
    expect(lstatSync(join(root, 'dist/link')).isSymbolicLink()).toBe(true);
    expect(page(root, 'index.html')).toContain('New');
    expect(readFileSync(join(root, 'dist/b/notes.txt'), 'utf8')).toBe('mine');
  });

  it('keeps guides and pictures written in it, and does not read them', async () => {
    const root = folder(guides);
    await build(root, 'docs/public');
    writeFileSync(join(root, 'docs/public/new.md'), '# New');
    writeFileSync(join(root, 'docs/public/new.png'), png(1, 1));
    expect(await build(root, 'docs/public')).toMatchObject({ pages: 2 });
    expect(files(join(root, 'docs/public'))).toEqual([...made, ...b, 'new.md', 'new.png'].sort());
    writeFileSync(join(root, 'docs/index.md'), '![x](public/new.png)');
    await expect(build(root, 'docs/public')).rejects.toThrow(
      'docs/index.md:1 "public/new.png" is in the output folder',
    );
  });

  it('stops before a change when something else is in the way', async () => {
    const root = folder(guides);
    await build(root);
    writeFileSync(join(root, 'docs/index.md'), '# New\n\n![p](p.png)');
    const before = page(root, 'index.html');
    const put: [string, () => void, string][] = [
      ['c.md', () => writeFileSync(join(root, 'dist/c'), 'mine'), '"c" is in the way of "c/index.html"'],
      ['c.md', () => symlinkSync(join(root, 'docs'), join(root, 'dist/c')), '"c" is in the way of "c/index.html"'],
      ['c.md', () => symlinkSync('nowhere', join(root, 'dist/c')), '"c" is in the way of "c/index.html"'],
      ['x.md', () => mkdirSync(join(root, 'dist/p.png')), '"p.png" is in the way of "p.png"'],
    ];
    for (const [name, make, message] of put) {
      writeFileSync(join(root, 'docs', name), '');
      make();
      await expect(build(root)).rejects.toThrow(message);
      expect(page(root, 'index.html')).toBe(before);
      rmSync(join(root, 'dist/c'), { force: true });
    }
    rmdirSync(join(root, 'dist/p.png'));
    mkdirSync(join(root, 'dist/c'));
    writeFileSync(join(root, 'dist/c/index.html'), 'mine');
    await expect(build(root)).rejects.toThrow('"c/index.html" is in the way of "c/index.html"');
    expect(page(root, 'c/index.html')).toBe('mine');
  });

  it('lets a page and a picture change places, and a name change its capitals', async () => {
    const root = folder({ 'docs/p.png.md': '# P', 'docs/index.md': '# A', 'docs/q.png': png(1, 1), 'docs/Two.md': '' });
    await build(root);
    expect(files(join(root, 'dist'))).toContain('p.png/index.html');
    renameSync(join(root, 'docs/q.png'), join(root, 'docs/p.png'));
    rmSync(join(root, 'docs/p.png.md'));
    renameSync(join(root, 'docs/Two.md'), join(root, 'docs/two.md'));
    writeFileSync(join(root, 'docs/index.md'), '![p](p.png)');
    await build(root);
    expect(files(join(root, 'dist'))).toEqual([...made, 'p.png', 'two/index.html', 'two/index.md'].sort());
  });

  it('does not trust its list', async () => {
    const root = folder({ ...guides, 'outside.txt': 'x', 'other/y.txt': 'y' });
    await build(root);
    mkdirSync(join(root, 'dist/.git'));
    writeFileSync(join(root, 'dist/.git/HEAD'), '');
    symlinkSync(join(root, 'other'), join(root, 'dist/link'));
    const list = [
      '../outside.txt',
      join(root, 'outside.txt'),
      'a/../../outside.txt',
      'link/y.txt',
      '.GIT/HEAD',
      '\0',
      '',
      '.',
    ];
    writeFileSync(join(root, 'dist/.bspress'), JSON.stringify({ files: list }));
    // The pages of the first build are not on that list, so they are in the way.
    await expect(build(root)).rejects.toThrow('is in the way of');
    for (const name of ['404.html', 'index.html', 'index.md', 'llms.txt', 'b', 'assets'])
      rmSync(join(root, 'dist', name), { recursive: true });
    await build(root);
    for (const name of ['outside.txt', 'other/y.txt', 'dist/.git/HEAD'])
      expect(existsSync(join(root, name)), name).toBe(true);
  });

  it('stays as it is when a page in it is no longer what press wrote', async () => {
    const root = folder(guides);
    await build(root);
    const mine = join(root, 'dist/b/index.html');
    writeFileSync(mine, 'mine');
    const before = readFileSync(join(root, 'dist/index.html'), 'utf8');
    writeFileSync(join(root, 'docs/index.md'), '# New');
    const message =
      '"dist/b/index.html" is not as press wrote it. Move it out of "dist" to keep it, or delete it. Nothing was changed';
    await expect(build(root)).rejects.toThrow(message);
    // Also when there is no such page any more.
    rmSync(join(root, 'docs/b.md'));
    await expect(build(root)).rejects.toThrow(message);
    expect(page(root, 'index.html')).toBe(before);
    expect(readFileSync(mine, 'utf8')).toBe('mine');
    renameSync(mine, join(root, 'mine.html'));
    await build(root);
    expect(page(root, 'index.html')).toContain('New');
    // Now it has nothing to do with press.
    mkdirSync(dirname(mine), { recursive: true });
    renameSync(join(root, 'mine.html'), mine);
    await build(root);
    expect(readFileSync(mine, 'utf8')).toBe('mine');
  });

  it('says how many files were changed when it is more than one', async () => {
    const root = folder(guides);
    await build(root);
    for (const name of ['404.html', 'index.html', 'b/index.html']) writeFileSync(join(root, 'dist', name), 'mine');
    await expect(build(root)).rejects.toThrow('"dist/404.html" and 2 more are not as press wrote them. Move them');
  });

  it('may have a list of an older press, which only has names', async () => {
    const root = folder(guides);
    await build(root);
    const list = Object.keys(JSON.parse(page(root, '.bspress')).files);
    writeFileSync(join(root, 'dist/.bspress'), JSON.stringify({ files: list }));
    writeFileSync(join(root, 'dist/b/index.html'), 'from an older press');
    rmSync(join(root, 'docs/b.md'));
    await build(root);
    expect(files(join(root, 'dist'))).toEqual(made);
  });

  it('stays as it is when the new files cannot all be written', async () => {
    const root = folder({ ...guides, 'docs/index.md': '# A\n\n![p](p.png)' });
    await build(root);
    const now = () =>
      readdirSync(join(root, 'dist'), { recursive: true, encoding: 'utf8' })
        .sort()
        .map((name) => [name, statSync(join(root, 'dist', name)).mtimeMs]);
    const before = now();
    const output = openOutput(await readConfig(root), join(root, 'dist'));
    const some: Files = new Map([
      ['index.html', { text: 'new' }],
      ['p.png', { copy: join(root, 'nope') }],
    ]);
    expect(() => writeFiles(output, some)).toThrow(
      '"dist" could not be written: "nope" cannot be used: no such file or directory. Nothing in it was changed',
    );
    expect(now()).toEqual(before);
  });

  it('has no bits of a first site that could not be written', async () => {
    const root = folder(guides);
    const output = openOutput(await readConfig(root), join(root, 'dist'));
    const some: Files = new Map([
      ['a.html', { text: '' }],
      ['b.png', { copy: join(root, 'nope') }],
    ]);
    expect(() => writeFiles(output, some)).toThrow('Nothing in it was changed');
    expect(files(join(root, 'dist'))).toEqual([]);
    await build(root);
    expect(files(join(root, 'dist'))).toEqual([...made, ...b].sort());
  });

  // On Windows a folder that is only for reading can be written to.
  it.skipIf(process.platform === 'win32')('can be put right after a build that stopped halfway', async () => {
    const root = folder({ ...guides, 'docs/c/d.md': '# D' });
    await build(root);
    writeFileSync(join(root, 'docs/index.md'), '# New');
    chmodSync(join(root, 'dist/c/d'), 0o555);
    const message =
      '"dist" could not be written: "dist/c/d/index.html" cannot be used: permission denied. The site in it is not whole: solve this, and build again';
    await expect(build(root)).rejects.toThrow(message);
    // The old page or the new one, but never none.
    for (const name of ['index.html', 'b/index.html', 'c/d/index.html'])
      expect(existsSync(join(root, 'dist', name)), name).toBe(true);
    expect(readdirSync(join(root, 'dist'))).not.toContain('.bspress-new');
    // A second time, with other words again.
    writeFileSync(join(root, 'docs/index.md'), '# Newer');
    await expect(build(root)).rejects.toThrow(message);
    chmodSync(join(root, 'dist/c/d'), 0o755);
    // What a person changes meanwhile is still seen.
    const kept = readFileSync(join(root, 'dist/b/index.html'));
    writeFileSync(join(root, 'dist/b/index.html'), 'mine');
    await expect(build(root)).rejects.toThrow('"dist/b/index.html" is not as press wrote it');
    writeFileSync(join(root, 'dist/b/index.html'), kept);
    rmSync(join(root, 'docs/c'), { recursive: true });
    await build(root);
    expect(page(root, 'index.html')).toContain('Newer');
    expect(files(join(root, 'dist'))).toEqual([...made, ...b].sort());
  });

  it('loses what a build left that was ended by force', async () => {
    const root = folder({ ...guides, 'dist/.bspress-new/0': 'x' });
    await build(root);
    expect(files(join(root, 'dist'))).toEqual([...made, ...b].sort());
    mkdirSync(join(root, 'dist/.bspress-new'));
    writeFileSync(join(root, 'dist/.bspress-new/0'), 'x');
    await build(root);
    expect(files(join(root, 'dist'))).toEqual([...made, ...b].sort());
  });

  it('is left alone when press did not make it', async () => {
    const root = folder({ ...guides, 'dist/mine.txt': 'x' });
    await expect(build(root)).rejects.toThrow('"dist" has files that press did not make');
    expect(files(join(root, 'dist'))).toEqual(['mine.txt']);
  });

  it('is left alone when its list cannot be read', async () => {
    for (const mark of [
      'Made by `bspress build`.\n',
      '{}',
      '{"files":[1]}',
      'null',
      '{"files":{"x.html":1}}',
      '{"files":null}',
    ]) {
      const root = folder({ ...guides, 'dist/.bspress': mark, 'dist/x.html': '' });
      await expect(build(root)).rejects.toThrow('"dist/.bspress" does not say which files press made');
      expect(files(join(root, 'dist'))).toEqual(['.bspress', 'x.html']);
    }
  });

  it('may be there and empty, or have only .git', async () => {
    for (const inside of ['dist', 'dist/.git']) {
      const root = folder(guides);
      mkdirSync(join(root, inside), { recursive: true });
      await build(root);
      expect(existsSync(join(root, 'dist/index.html'))).toBe(true);
    }
  });

  it('gets nothing in .git, and nothing outside', async () => {
    const root = folder({ 'docs/index.md': '![x](.GIT/x.png)', 'docs/.GIT/x.png': png(1, 1) });
    await expect(build(root)).rejects.toThrow('".GIT/x.png" cannot be written: ".GIT" is not for pages');
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  // On Windows a `\` cannot stand in a name.
  it.skipIf(process.platform === 'win32')('gets nothing outside from an odd name', async () => {
    const root = folder({ 'docs/index.md': '# A', 'docs/x\\..\\..\\..\\esc.md': '# B' });
    await expect(build(root)).rejects.toThrow(
      '"x/../../../esc/index.html" cannot be written: it does not stay in the output folder',
    );
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('stays as it is when a page and a picture need the same name', async () => {
    const root = folder(guides);
    await build(root);
    writeFileSync(join(root, 'docs/index.md'), '# A\n\n![p](p.png)');
    writeFileSync(join(root, 'docs/P.png.md'), '# P');
    await expect(build(root)).rejects.toThrow('"P.png/index.html" needs a folder where "p.png" is a file');
    expect(existsSync(join(root, 'dist/index.html'))).toBe(true);
  });

  it('cannot be a file, or hold the guides or the settings', async () => {
    const root = folder({ ...guides, dist: '', 'docs/.bspress': '', '.bspress': '' });
    symlinkSync('nowhere', join(root, 'broken'));
    for (const out of ['dist', 'broken']) await expect(build(root, out)).rejects.toThrow(`"${out}" is not a folder`);
    for (const out of ['docs', '.', '..'])
      await expect(build(root, out)).rejects.toThrow('holds the guides or the settings');
    expect(existsSync(join(root, 'docs/index.md'))).toBe(true);
  });

  it('cannot hold the settings when the guides are elsewhere', async () => {
    const config = settings({ sources: [{ from: '../guides', at: '/' }] });
    const root = folder({ 'guides/a.md': '', 'site/press.config.js': config, 'site/.bspress': '{"files":[]}' });
    await expect(build(join(root, 'site'), '.')).rejects.toThrow('holds the guides or the settings');
  });

  it('cannot hold the guides by another name', async () => {
    const root = folder({ 'site/guides/index.md': '# A', 'site/.bspress': '{"files":["guides/index.md"]}' });
    symlinkSync(join(root, 'site/guides'), join(root, 'g'));
    symlinkSync(join(root, 'site'), join(root, 'out'));
    const tries = [
      ['g', 'site'],
      ['site/guides', 'out'],
      ['g', 'out'],
    ];
    // Where capitals make no difference.
    if (existsSync(join(root, 'SITE'))) tries.push(['site/guides', 'Site']);
    for (const [from, out] of tries) {
      writeFileSync(join(root, 'press.config.js'), settings({ sources: [{ from, at: '/' }] }));
      await expect(build(root, out), `${from} ${out}`).rejects.toThrow('holds the guides or the settings');
      expect(existsSync(join(root, 'site/guides/index.md'))).toBe(true);
    }
  });

  it('gets the pictures, and nothing else from the guides', async () => {
    const root = folder({ ...guides, 'docs/secret.txt': 'x', 'docs/index.md': '# A\n\n![one](p.png "T")' });
    await build(root, 'out/site');
    expect(files(join(root, 'out/site'))).toEqual([...made, ...b, 'p.png'].sort());
    expect(readFileSync(join(root, 'out/site/index.html'), 'utf8')).toContain(
      '<img src="/p.png" alt="one" title="T" width="1" height="1">',
    );
  });

  it('is not touched by a link to a folder named like a picture', async () => {
    const root = folder({ 'docs/index.md': '# A' });
    await build(root);
    mkdirSync(join(root, 'docs/shots.png'));
    writeFileSync(join(root, 'docs/index.md'), '[x](shots.png/)');
    await expect(build(root)).rejects.toThrow('docs/index.md:1 "shots.png/" is not a guide');
    expect(page(root, 'index.html')).toContain('A');
  });
});

describe('extensibility hooks', () => {
  it('runs markdown, head, and onBuilt hooks during build', async () => {
    const root = folder({
      'docs/index.md': '# Tea\n\nDrink tea.',
      'docs/cup.md': '# Cup\n\nPour tea.',
      'press.config.ts': `
        import { writeFileSync } from 'node:fs';
        import { join } from 'node:path';
        export default {
          title: 'Tea',
          markdown(md) {
            md.core.ruler.push('mark-tea', (state) => {
              for (const token of state.tokens)
                for (const child of token.children ?? [])
                  if (child.type === 'text') child.content = child.content.replaceAll('tea', 'matcha');
            });
          },
          head(page) {
            return [\`<meta name="x-page" content="\${page.path}:\${page.isHome}:\${page.isMissing}">\`];
          },
          async onBuilt(summary) {
            writeFileSync(join(summary.outDir, 'summary.json'), JSON.stringify(summary));
          },
        };
      `,
    });
    await build(root);
    const home = page(root, 'index.html');
    const cup = page(root, 'cup/index.html');
    const missing = page(root, '404.html');
    expect(home).toContain('<p>Drink matcha.</p>');
    expect(home).toContain('<meta name="description" content="Drink matcha.">');
    expect(home).toContain('<meta name="x-page" content="/:false:false">');
    expect(cup).toContain('<p>Pour matcha.</p>');
    expect(cup).toContain('<meta name="x-page" content="/cup/:false:false">');
    expect(missing).toContain('<meta name="x-page" content="/404.html:false:true">');
    const summary = JSON.parse(page(root, 'summary.json'));
    expect(summary).toMatchObject({
      outDir: join(root, 'dist'),
      pages: 2,
      examples: 0,
      policy: expect.stringContaining("default-src 'self'"),
    });
    expect(summary.files).toContain('index.html');
    expect(summary.files).toContain('cup/index.html');
    expect(summary.files).toContain('404.html');
  });
});
