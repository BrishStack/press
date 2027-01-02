import { existsSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { build, check, createDrawing } from '../src/build/index.js';
import { readConfig } from '../src/config/index.js';
import { folder, settings } from './folder.js';

vi.setConfig({ testTimeout: 60_000 });

const fence = (code: string, info = 'tsx live') => `\`\`\`${info}\n${code}\n\`\`\`\n`;
const TEA = 'export default () => <p>Tea</p>;';

/** The site that these files make: how to read one of its files, and the names of those of the examples. */
async function make(files: Record<string, string>) {
  const root = folder(files);
  await build(root);
  const read = (file: string) => readFileSync(join(root, 'dist', file), 'utf8');
  const live = existsSync(join(root, 'dist/assets/live')) ? readdirSync(join(root, 'dist/assets/live')) : [];
  return {
    root,
    read,
    live,
    scripts: live.filter((name) => name.endsWith('.js')).map((n) => read(`assets/live/${n}`)),
  };
}

describe('a package.json that cannot be read', () => {
  it.each(['{ "name": "tea", }', ''])('is named: %j', async (text) => {
    const root = folder({ 'site/docs/index.md': `# A\n\n${fence(TEA)}`, 'package.json': text });
    const site = join(root, 'site');
    for (const start of [build(site), check(site)])
      await expect(start).rejects.toThrow('@brishstack/press: "../package.json" is not valid JSON: ');
    writeFileSync(join(root, 'package.json'), 'null');
    await build(site);
    await check(site);
  });
});

describe('files that an example uses', () => {
  it('go with it: modules, styles and pictures', async () => {
    const { read, live, scripts } = await make({
      'docs/index.md': `# A\n\n${fence("import { cup } from './cup.js';\nimport './cup.css';\nimport leaf from './leaf.svg';\nexport default () => <img alt={cup} src={leaf} />;")}`,
      'docs/cup.ts': "export const cup: string = 'a cup';",
      'docs/cup.css': '.cup { background: url(./leaf.svg) }',
      'docs/leaf.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    expect(scripts.join()).toContain('a cup');
    const leaf = live.find((name) => name.endsWith('.svg'));
    expect(scripts.join()).toContain(`/assets/live/${leaf}`);
    expect(read('assets/live.css')).toContain(`.cup{background:url(/assets/live/${leaf})}`);
    expect(read('assets/press.css')).not.toContain('.cup');
  });

  it.each([
    ['an import', "import '../../secret.js';"],
    ['a text', "import text from '../../secret.txt?raw';\nconsole.log(text);"],
    ['many at once', "console.log(import.meta.glob('../../*.txt', { query: '?raw', eager: true }));"],
    ['an address', "console.log(new URL('../../secret.txt', import.meta.url).href);"],
    ['a style in a style', "import './import.css';"],
    ['a picture in a style', "import './picture.css';"],
  ])('are not read outside of the guides and the site: %s', async (_, code) => {
    const root = folder({
      'site/docs/index.md': `# A\n\n${fence(`${code}\n${TEA}`)}`,
      'site/docs/import.css': '@import "../../secret.css";',
      'site/docs/picture.css': '.a { background: url(../../secret.gif) }',
      'secret.js': '',
      'secret.txt': 'secret',
      'secret.css': '.secret { color: red }',
      'secret.gif': 'GIF89a',
    });
    await expect(build(join(root, 'site'))).rejects.toThrow(
      /1 problem\n {2}docs\/[\w.]+:\d "[^"]*secret\.\w+[^"]*" is outside the folder of the guides and that of the site$/,
    );
    expect(existsSync(join(root, 'site/dist'))).toBe(false);
  });
});

describe('a worker', () => {
  const start = "new Worker(new URL('./w.js', import.meta.url), { type: 'module' });";
  it.each([
    ['by its address', `const go = () => ${start}`, 'docs/index.md:4'],
    ['a shared one', "const go = () => new SharedWorker(new URL('./w.js', import.meta.url));", 'docs/index.md:4'],
    ['by a query', "import W from './w.js?worker';\nconsole.log(W);", 'docs/index.md:4'],
    ['in a script', "import W from './w.js?worker&inline';\nconsole.log(W);", 'docs/index.md:4'],
    ['only its address', "import W from './w.js?worker&url';\nconsole.log(W);", 'docs/index.md:4'],
    ['a shared one by a query', "import W from './w.js?sharedworker';\nconsole.log(W);", 'docs/index.md:4'],
    ['of a file beside the guide', "import './helper.js';", 'docs/helper.js:1'],
  ])('is refused, as it could bring any file with it: %s', async (_, code, place) => {
    const root = folder({
      'site/docs/index.md': `# A\n\n${fence(`${code}\n${TEA}`)}`,
      'site/docs/helper.js': `export const go = () => ${start}`,
      'site/docs/w.js': "import secret from '../../secret.js';\npostMessage(secret);",
      'secret.js': "export default 'secret';",
    });
    await expect(build(join(root, 'site'))).rejects.toThrow(
      `1 problem\n  ${place} "docs/w.js" is a worker, which an example cannot have`,
    );
    expect(existsSync(join(root, 'site/dist'))).toBe(false);
  });

  it('of a package works', async () => {
    const { root } = await make({
      'docs/index.md': `# A\n\n${fence(`import { go } from 'tea';\ngo();\n${TEA}`)}`,
      'node_modules/tea/package.json': '{"name":"tea","version":"1.0.0","type":"module","exports":"./index.js"}',
      'node_modules/tea/index.js': `export const go = () => ${start}`,
      'node_modules/tea/w.js': "import cup from './cup.js';\npostMessage(cup);",
      'node_modules/tea/cup.js': "export default 'a cup in a worker';",
    });
    const files = readdirSync(join(root, 'dist'), { recursive: true, encoding: 'utf8' }).filter((n) =>
      n.endsWith('.js'),
    );
    const texts = files.map((name) => readFileSync(join(root, 'dist', name), 'utf8'));
    expect(texts.filter((text) => text.includes('a cup in a worker'))).toHaveLength(1);
  });
});

describe('packages of an example', () => {
  const secret = { 'secret.js': "export default 'secret';" };
  it('do not lead to other files', async () => {
    const root = folder({
      ...secret,
      'site/package.json': '{"name":"site","imports":{"#s":"./docs/link.js"}}',
      'site/docs/index.md': `# A\n\n${fence(`import a from 'tea/../../../secret.js';\nimport b from '#s';\nexport default () => a + b;`)}`,
      'site/node_modules/tea/package.json': '{"name":"tea","version":"1.0.0"}',
      'site/node_modules/tea/index.js': 'export default 1;',
    });
    symlinkSync(join(root, 'secret.js'), join(root, 'site/docs/link.js'));
    await expect(build(join(root, 'site'))).rejects.toThrow(
      /2 problems\n {2}docs\/index\.md:4 "tea\/[^"]*" is not in the package "tea"\n {2}docs\/index\.md:5 "#s" is outside/,
    );
  });

  it('may be linked, with their own packages, but no file beside them', async () => {
    const files = (cup: string) => ({
      ...secret,
      'site/docs/index.md': `# A\n\n${fence("import tea from 'tea';\nexport default () => tea;")}`,
      'tea/package.json': '{"name":"tea","version":"1.0.0","type":"module","main":"index.js"}',
      'tea/index.js': `import cup from '${cup}';\nexport default cup;`,
      'cup/package.json': '{"name":"cup","version":"1.0.0","type":"module","main":"index.js"}',
      'cup/index.js': "export default 'a linked cup';",
      'site/node_modules/x': '',
      'tea/node_modules/x': '',
    });
    const link = (root: string) => {
      symlinkSync(join(root, 'tea'), join(root, 'site/node_modules/tea'));
      symlinkSync(join(root, 'cup'), join(root, 'tea/node_modules/cup'));
      return join(root, 'site');
    };
    await build(link(folder(files('cup'))));
    await expect(build(link(folder(files('../secret.js'))))).rejects.toThrow('../secret.js is outside the folder');
  });
});

it('nothing of the shell gets into an example', async () => {
  vi.stubEnv('VITE_KEY', 'a secret of the shell');
  try {
    const { scripts } = await make({
      'docs/index.md': `# A\n\n${fence('export default () => JSON.stringify(import.meta.env);')}`,
    });
    expect(scripts.join()).not.toContain('a secret of the shell');
  } finally {
    vi.unstubAllEnvs();
  }
});

describe('live examples', () => {
  const plain = '# B\n\n```tsx\nconst a = 1;\n```\n';

  it('add nothing to a page that has none', async () => {
    const without = await make({ 'docs/b.md': plain, 'docs/c.md': `# C\n\n${fence(TEA, 'tsx')}` });
    const both = await make({ 'docs/b.md': plain, 'docs/c.md': `# C\n\n${fence(TEA)}` });
    expect(without.live).toEqual([]);
    expect(existsSync(join(without.root, 'dist/assets/live.js'))).toBe(false);
    for (const file of ['assets/press.css', 'assets/press.js'])
      expect(both.read(file) === without.read(file)).toBe(true);
    expect(both.read('b/index.html')).not.toContain('live');
    expect(both.read('c/index.html')).toMatch(/<script type="module" src="\/assets\/live\.js\?v=\w{10}" /);
    expect(both.read('c/index.html')).not.toContain('press.js');
  });

  it('bring a new style and script with a new address, so that no browser uses the old ones', async () => {
    const quoted = '\n\n```html\n<link href="/assets/live.css">\n```\n';
    const styled = (colour: string) =>
      make({
        'docs/index.md': `# A\n\n${fence('import \'./cup.css\';\nexport default () => <b class="cup">Tea</b>;')}${quoted}`,
        'docs/cup.css': `.cup { color: ${colour} }`,
      });
    const [red, same, blue] = [await styled('red'), await styled('red'), await styled('blue')];
    const address = ({ read }: typeof red, file: string) =>
      read('index.html').match(new RegExp(`"(/assets/${file}[^"]*)"`))![1];
    expect(address(red, 'live.css')).toMatch(/^\/assets\/live\.css\?v=\w{10}$/);
    expect(address(same, 'live.css')).toBe(address(red, 'live.css'));
    expect(address(blue, 'live.css')).not.toBe(address(red, 'live.css'));
    expect(address(blue, 'live.js')).toBe(address(red, 'live.js'));
    // What a guide says stays as it is.
    expect(red.read('index.html').split('</head>')[1]).not.toContain('?v=');
  });

  it('have a small script each, also when they are the same, and share the rest', async () => {
    const { read, live } = await make({
      'docs/index.md': `# A\n\n${fence(TEA)}\n${fence(TEA)}`,
      'docs/b.md': `# B\n\n${fence(TEA, 'js live')}\n${fence(TEA, 'jsx live')}\n${fence('export default () => 1 as number;', 'ts live')}`,
    });
    expect(live.filter((name) => name.startsWith('example-'))).toHaveLength(5);
    const asked = ['index.html', 'b/index.html'].flatMap((file) =>
      [...read(file).matchAll(/data-live="\/assets\/live\/([^"]+)"/g)].map(([, name]) => name),
    );
    for (const name of asked) expect(read(`assets/live/${name}`).length).toBeLessThan(400);
    expect(asked.sort()).toEqual(live.filter((name) => name.startsWith('example-')).sort());
  });

  it('stand under the base, with their heights in the style', async () => {
    const { read, live } = await make({
      'press.config.ts': settings({ title: 'T', base: '/tea/' }),
      'docs/index.md': `# A\n\n${fence(TEA, 'tsx live height=300')}\n${fence(TEA, 'tsx live=frame height=90')}`,
    });
    const page = read('index.html');
    expect(page).toMatch(/data-live="\/tea\/assets\/live\/example-[^"]+\.js" [^>]*data-height="300"/);
    const [, name] = /data-live="\/tea\/assets\/live\/(example-[^"]+\.html)" [^>]*data-frame/.exec(page)!;
    expect(live).toContain(name);
    expect(read(`assets/live/${name}`)).toContain('<meta name="robots" content="noindex">');
    expect(read('assets/live.css')).toContain(
      '[data-height="90"]{min-height:90px}[data-height="300"]{min-height:300px}',
    );
    expect(page).not.toContain('style=');
  });

  it('have the classes that are in them in the style, and only theirs', async () => {
    const { read } = await make({
      'docs/index.md': `# A\n\n${fence('export default () => <p class="rotate-12 [&_b]:rotate-3 [&>i]:rotate-6"><b>Tea</b></p>;')}\n${fence('<p class="rotate-45" />', 'tsx')}`,
    });
    expect(read('assets/live.css')).toContain('.rotate-12');
    // The compiler writes these with `&amp;` and `&gt;`, as in HTML.
    expect(read('assets/live.css')).toMatch(/rotate-3 b\s*\{/);
    expect(read('assets/live.css')).toMatch(/rotate-6\s*>\s*i\s*\{/);
    expect(read('assets/live.css')).not.toContain('.rotate-45');
    expect(read('assets/press.css')).not.toContain('.rotate-12');
  });

  it('import another block of the guide by its file', async () => {
    const { scripts } = await make({
      'docs/index.md': `# A\n\n${fence("import { cup } from './cup.js';\nexport default () => cup;")}\n${fence("export const cup = 'from the block';", 'ts cup.ts')}`,
    });
    expect(scripts.join()).toContain('from the block');
  });

  it.each([
    ['a mistake in the writing', 'const a = ;', 4, /Unexpected token/],
    ['no such package', `import 'no-such-package';\n${TEA}`, 4, /there is no "no-such-package" to import/],
    [
      'a part of Node',
      `\nimport { join } from 'node:path';\nconsole.log(join);\n${TEA}`,
      5,
      /does not work in a browser/,
    ],
    ['no such file', `\nimport './nope.js';\n${TEA}`, 5, /there is no ".\/nope.js"/],
    ['no such export', `\nimport { nope } from '@brishstack/js';\nnope();\n${TEA}`, 5, /nope/],
    ['no plain CSS', `import './a.scss';\n${TEA}`, 4, /"\.\/a\.scss" is no plain CSS/],
    ['no default export', 'export const a = 1;', 3, /needs a default export/],
  ])('stop a build, with the line: %s', async (_, code, line, message) => {
    const root = folder({ 'docs/index.md': `# A\n\n${fence(code)}`, 'docs/a.scss': '' });
    const error = await build(root).then(String, (reason: Error) => reason.message);
    expect(error).toMatch(message);
    expect(error).toMatch(new RegExp(`1 problem\\n {2}docs/index\\.md:${line} [^\\n]+$`));
  });

  it('stay on their page when only a text has changed, there or in another guide', async () => {
    const guide = (text: string) => `# A\n\n${text}\n\n${fence(TEA, 'tsx live=frame')}`;
    const root = folder({ 'docs/index.md': guide('One.') });
    const draw = await createDrawing(await readConfig(root), join(root, 'dist'));
    const page = async () => {
      const file = (await draw()).files.get('index.html')!;
      return 'text' in file ? String(file.text) : '';
    };
    expect(await page()).toContain('data-live="/assets/live/example-');
    for (const text of ['Two.', 'Three.']) {
      writeFileSync(join(root, 'docs/index.md'), guide(text));
      const html = await page();
      expect(html).toContain(text);
      expect(html).toContain('data-live="/assets/live/example-');
      expect(html).toContain('assets/live.js');
      writeFileSync(join(root, 'docs/b.md'), `# ${text}`);
      expect(await page()).toContain('data-live="/assets/live/example-');
    }
  });

  it('take only a script of the same path for another block', async () => {
    const { read, scripts } = await make({
      'docs/index.md': `# A\n\n${[
        fence("import './cup.css';\nexport default () => 'cup';", 'tsx cup.tsx live'),
        fence("export const w = 'FIRST';", 'ts src/a/index.ts'),
        fence("export const w = 'SECOND';", 'ts src/b/index.ts'),
        fence("import { w } from './b/index.js';\nexport default () => w;", 'tsx src/app.tsx live'),
        fence("import own from './own.js';\nexport default () => own;", 'ts own.ts live'),
        fence("export const names = 'BLOCK';", 'ts names.ts'),
        fence('export default () => names;', 'tsx live from=parts/tea.tsx'),
      ].join('\n')}`,
      'docs/cup.css': '.cup { order: 639 }',
      'docs/own.ts': "export default 'BESIDE';",
      'docs/parts/tea.tsx': "import { names } from './names.js';\nexport default () => names;",
      'docs/parts/names.ts': "export const names = 'FILE';",
    });
    expect(read('assets/live.css')).toContain('639');
    const text = scripts.join();
    expect(['FIRST', 'SECOND', 'BLOCK', 'FILE', 'BESIDE'].filter((each) => text.includes(each))).toEqual([
      ...['SECOND', 'FILE', 'BESIDE'],
    ]);
  });

  it('in a frame are in the language of each page, also from one file', async () => {
    const block = (path: string) => fence(TEA, `tsx live=frame from=${path}`);
    const { read } = await make({
      'press.config.js': settings({ languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } } }),
      'docs/index.md': `# A\n\n${block('tea.tsx')}`,
      'docs/bn/index.md': `# ক\n\n${block('../tea.tsx')}`,
      'docs/tea.tsx': TEA,
    });
    const frame = (page: string) => read(/data-live="\/([^"]+)"/.exec(read(page))![1]!);
    expect(frame('index.html')).toContain('<title>Example: A</title>');
    expect(frame('bn/index.html')).toContain('<title>উদাহরণ: ক</title>');
  });

  it('in a frame have one <main>: their own, or that of the frame', async () => {
    const { read } = await make({
      'docs/index.md': `# A\n\n${fence('export default () => <main>Tea</main>;', 'tsx live=frame')}\n\n${fence(TEA, 'tsx live=frame')}`,
    });
    const [own, none] = [...read('index.html').matchAll(/data-live="\/([^"]+)"/g)].map(([, path]) => read(path!));
    expect(own).toContain('<div class="run"');
    expect(own).not.toContain('<main');
    expect(none).toContain('<main class="run"');
  });

  it.each(['a.json', 'a.mts', 'a.css'])('cannot be a file that does not run: %s', async (name) => {
    const root = folder({ 'docs/index.md': `# A\n\n${fence('1', `ts live from=${name}`)}`, [`docs/${name}`]: '1' });
    await expect(build(root)).rejects.toThrow(
      `1 problem\n  docs/index.md:3 "live" works with tsx, ts, jsx and js, and "${name}" is none of them`,
    );
  });

  it('may be several from one file', async () => {
    const block = fence(TEA, 'tsx live from=tea.tsx');
    const { read } = await make({ 'docs/index.md': `# A\n\n${block}\n${block}`, 'docs/tea.tsx': TEA });
    expect(read('index.html').match(/data-live="\/assets\/live\/example-/g)).toHaveLength(2);
  });

  it('are made again when a file they use has changed, also one of which only a value is left', async () => {
    const root = folder({
      'docs/index.md': `# A\n\n${fence("import { cup } from './cup.js';\nexport default () => cup;")}`,
      'docs/cup.ts': "export const cup = 'small';",
    });
    const draw = await createDrawing(await readConfig(root), join(root, 'dist'));
    const text = async () => JSON.stringify([...(await draw()).files.values()]);
    expect(await text()).toContain('small');
    writeFileSync(join(root, 'docs/cup.ts'), "export const cup = 'large';");
    expect(await text()).toContain('large');
  });
});
