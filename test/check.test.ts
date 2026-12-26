import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { build } from '../src/build/index.js';
import { findTypeScript } from '../src/check/types.js';
import { runCli } from '../src/cli.js';
import { folder, png, settings } from './folder.js';

vi.setConfig({ testTimeout: 60_000 });

/** What `bspress check` says of these files, without the head line. */
async function check(files: Record<string, string | Uint8Array>, ...args: string[]) {
  const root = folder(files);
  // Another TypeScript than that of press: TSC=…/node_modules/.bin/tsc npm test
  const { TSC } = process.env;
  if (TSC) {
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    symlinkSync(join(dirname(dirname(TSC)), 'typescript'), join(root, 'node_modules/typescript'));
  }
  const said: string[] = [];
  const say = (text: string) => said.push(text);
  const code = await runCli(['check', ...args], { cwd: root, print: say, error: say });
  const text = said.join('\n');
  return { root, code, text, problems: text.split(/\n {2}(?! )/).slice(1) };
}
const fence = (code: string, info = 'tsx') => `\`\`\`${info}\n${code}\n\`\`\`\n`;
const TEA = 'export default () => <p>Tea</p>;';
const BUTTON = `import { Button } from '@brishstack/ui/button';\n\nexport default () => <Button variant="primary">Save</Button>;`;

describe('bspress check', () => {
  it('says that all is well, and writes nothing', async () => {
    const temp = folder();
    vi.stubEnv('TMPDIR', temp);
    onTestFinished(() => void vi.unstubAllEnvs());
    const { root, code, text } = await check({
      'docs/index.md': `# A\n\n${fence(BUTTON, 'tsx live')}\n${fence('const a: number = 1;', 'ts')}\n${fence('ls', 'sh')}`,
      'docs/b.md': '# B',
    });
    expect({ code, text }).toEqual({
      code: 0,
      text: expect.stringMatching(/^Checked 2 pages and 2 examples: no problems \(\d+\.\d s\)$/),
    });
    expect(readdirSync(root).filter((name) => name !== 'node_modules')).toEqual(['docs']);
    expect(readdirSync(temp).filter((name) => name.startsWith('bspress-check-'))).toEqual([]);
  });

  const wrong = [
    '# A',
    '',
    '[x](nope.md) [y](#nope)',
    '![p](nope.png)',
    '![](p.png)',
    '',
    '#### Deep',
    '',
    '# Again',
    '',
    '```ts',
    "import { nope } from '@brishstack/js';",
    '',
    "const a: number = 'one';",
    '```',
    '',
    '- in a list',
    '',
    '  ```tsx',
    "  import { Button } from '@brishstack/ui/button';",
    "  import x from 'not-there';",
    '',
    '  <Button variant="loud" />;',
    '  ```',
    '',
    '> ```js',
    "> import { a } from './beside.js';",
    '> const b = (c) => c;',
    '> a(b(1).nope.nope);',
    '> [].nope;',
    '> ```',
    '',
    '```tsx live',
    '',
    'export const Tea = () => <p>Tea</p>;',
    'Tea.nope;',
    '```',
  ];
  const told = (shift: number) => [
    `docs/index.md:${shift + 3} there is no "nope.md"`,
    `docs/index.md:${shift + 3} there is no section "#nope" in docs/index.md`,
    `docs/index.md:${shift + 4} there is no picture "nope.png"`,
    `docs/index.md:${shift + 5} a picture needs a description, such as ![A green leaf](p.png)`,
    `docs/index.md:${shift + 7} the heading "Deep" skips a level: "##" comes after "#", not "####"`,
    `docs/index.md:${shift + 9} "Again" is a second title: only one heading can have a single "#"`,
    expect.stringMatching(`^docs/index.md:${shift + 12} .*no exported member 'nope'`),
    expect.stringMatching(`^docs/index.md:${shift + 14} Type 'string' is not assignable to type 'number'.`),
    expect.stringMatching(`^docs/index.md:${shift + 21} Cannot find module 'not-there'`),
    expect.stringMatching(`^docs/index.md:${shift + 23} No overload matches this call`),
    expect.stringMatching(`^docs/index.md:${shift + 27} Cannot find module .*'./beside.js'`),
    expect.stringMatching(`^docs/index.md:${shift + 30} Property 'nope' does not exist`),
    expect.stringMatching(`^docs/index.md:${shift + 33} a live example needs a default export`),
    expect.stringMatching(`^docs/index.md:${shift + 36} Property 'nope' does not exist`),
  ];
  it.each([
    ['', '\n', 0],
    ['with Windows line ends', '\r\n', 0],
    ['after front matter', '\n', 4],
  ])('tells every problem at once, with its line %s', async (_, end, shift) => {
    const front = shift ? ['---', 'title: Tea', 'other: 1', '---'] : [];
    const text = [...front, ...wrong].join(end);
    const { code, problems } = await check({ 'docs/index.md': text, 'docs/p.png': png(1, 1) });
    expect(problems.map((each) => each.split('\n')[0])).toEqual(told(shift));
    expect(code).toBe(1);
  });

  it('knows the names that each folder declares', async () => {
    const { problems } = await check({
      'press.config.js': settings({
        sources: [
          { from: 'a', at: '/a' },
          { from: 'b', at: '/b' },
          { from: 'c', at: '/c' },
        ],
      }),
      'a/index.md': `# A\n\n${fence('<button onClick={save}>{roast()}</button>;')}`,
      'a/examples.ts': 'declare const save: () => void;\ndeclare const roast: () => string;\n',
      'b/deep/index.md': `# B\n\n${fence('const list = roast.list;\nsave();', 'ts')}`,
      'b/examples.ts': `import type { Renderable } from '@brishstack/js';\ndeclare global {\n  const roast: { list: Renderable };\n}\n`,
      'c/index.md': '# C\n\n```ts\n1;\n```',
      'c/examples.ts': '\ndeclare const a: Nope;',
    });
    expect(problems).toEqual([
      "b/deep/index.md:5 Cannot find name 'save'.",
      "c/examples.ts:2 Cannot find name 'Nope'.",
    ]);
  });

  it('knows a module that a folder declares only by the name it has there', async () => {
    const declared = ['*/App.js', '*/lib/pot.js', '*.tea'].map(
      (name) => `declare module '${name}' {\n  export const App: number;\n}\n`,
    );
    const names = ['./App.js', '../App.js', './lib/pot.js', './real.tea', './real.js', './beside.js'];
    const wrong = ['./typo/App.js', './pot.js', './nope.tea', '/lib/App.js'];
    const imports = (list: string[]) => list.map((name) => `import { App } from '${name}';\nApp;`);
    const { problems } = await check({
      'docs/examples.ts': declared.join(''),
      'docs/deep/index.md': `# A\n\n${imports([...names, ...wrong])
        .map((code) => fence(code, 'ts'))
        .join(
          '',
        )}\n${fence('export const App = 1;', 'ts beside.js')}\n${fence(`import './nope/App.js';`, 'ts check=no')}`,
      'docs/deep/real.tea': '',
      'docs/deep/real.ts': 'export const App = 1;',
    });
    expect(problems).toEqual([
      'docs/deep/index.md:28 there is no file "./typo/App.js"',
      // Not declared under that name at all.
      expect.stringMatching(/^docs\/deep\/index.md:32 Cannot find module '.\/pot.js'/),
      'docs/deep/index.md:36 there is no file "./nope.tea"',
      'docs/deep/index.md:40 there is no file "/lib/App.js"',
    ]);
  });

  it('leaves a block out that says check=no', async () => {
    expect((await check({ 'docs/index.md': `# A\n\n${fence('nope(', 'ts check=no')}` })).code).toBe(0);
  });

  it('finds what an example imports beside its guide, and in a named block of it', async () => {
    const { problems } = await check({
      'docs/deep/index.md': `# A\n\n${fence(`import { tea } from '../lib/tea.js';\nimport { cup } from './cup.js';\nconst a: string = tea + cup;`, 'ts')}\n${fence('export const cup = 1;', 'ts cup.ts')}`,
      'docs/b.md': `# B\n\n${fence(`import { cup } from './cup.js';`, 'ts')}`,
      'docs/lib/tea.ts': 'export const tea = 1;',
    });
    expect(problems).toEqual([
      expect.stringMatching(/^docs\/b.md:4 Cannot find module '.\/cup.js'/),
      "docs/deep/index.md:6 Type 'number' is not assignable to type 'string'.",
    ]);
  });

  it('lets elements stand side by side, and JavaScript do without types', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence('<b>1</b>\n<i class={2 as never}>2</i>\n<i nope="x" />')}\n${fence('const a = (b) => b;\nimport { signal } from "@brishstack/js";\nconst [list, set] = signal([]);\nset([1]);\nlist().nope;\nObject.freeze([]).includes(1);', 'js')}\n${fence('const a = (b) => b;', 'ts')}`,
    });
    expect(problems).toEqual([
      expect.stringMatching(/^docs\/index.md:6 [\s\S]*'nope'/),
      "docs/index.md:14 Property 'nope' does not exist on type 'any[]'.",
      expect.stringMatching(/^docs\/index.md:19 Parameter 'b' implicitly has an 'any' type/),
    ]);
  });

  it('tells a mistake in the writing once', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence('export default () => <b>x</i>;', 'tsx live')}`,
    });
    expect(new Set(problems.map((each) => each.split(' ')[0]))).toEqual(new Set(['docs/index.md:4']));
    expect(problems.join()).not.toContain('Unexpected');
  });
});

describe('the TypeScript', () => {
  it('is that of the project', async () => {
    const root = folder({
      'docs/index.md': '# A\n\n```ts\n1;\n```',
      'node_modules/typescript/package.json': '{"name":"typescript","version":"0.0.1","bin":{"tsc":"./x.cjs"}}',
      'node_modules/typescript/x.cjs': `console.log('error TS1: mine'); process.exit(1);`,
    });
    const said: string[] = [];
    expect(await runCli(['check'], { cwd: root, print: () => {}, error: (text) => said.push(text) })).toBe(1);
    expect(said.join()).toContain('TypeScript 0.0.1 says: error TS1: mine');
  });

  it('is asked for when it is not there', () => {
    expect(() => findTypeScript([folder()])).toThrow(
      'the examples are checked with TypeScript, which is not installed. Add it with: npm install --save-dev typescript',
    );
  });
});

describe('an example from a file', () => {
  const file = `// Tea.\n${BUTTON}\n`;
  it('must stand in that file as it is', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence(BUTTON, 'tsx live from=parts/tea.tsx')}\n${fence(`${BUTTON} `, 'tsx from=./parts/tea.tsx')}\n${fence('', 'tsx from=parts/tea.tsx')}\n${fence('a', 'css from=parts/no.css')}\n${fence('export default', 'tsx from=parts/tea.tsx')}`,
      'docs/parts/tea.tsx': file.replaceAll('\n', '\r\n'),
    });
    expect(problems).toEqual([
      'docs/index.md:9 this is not as it stands in docs/parts/tea.tsx',
      'docs/index.md:15 this is not as it stands in docs/parts/tea.tsx',
      'docs/index.md:19 there is no file "parts/no.css"',
      'docs/index.md:23 this is not as it stands in docs/parts/tea.tsx',
    ]);
  });

  it('is checked as the whole file, with its own lines', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence('const a = 1;', 'ts from=a.ts')}`,
      'docs/a.ts': `import { b } from './b.js';\nconst a = 1;\nconst c: string = b;\n`,
      'docs/b.ts': 'export const b = 1;',
    });
    expect(problems).toEqual(["docs/a.ts:3 Type 'number' is not assignable to type 'string'."]);
  });

  it('is never read from outside the guides and the folder of the settings', async () => {
    const root = folder({
      'secret.ts': 'export default 1;',
      'site/docs/index.md': `# A\n\n${fence('export default 1;', 'ts from=../../secret.ts')}\n${fence('export default 1;', 'ts from=link.ts')}\n${fence(`import x from '../../secret.js';\nimport y from './link.js';\nimport z from '/etc/hosts?raw';\nexport default [x, y, z];`, 'ts live')}`,
    });
    symlinkSync(join(root, 'secret.ts'), join(root, 'site/docs/link.ts'));
    await expect(build(join(root, 'site'))).rejects.toThrow(`5 problems
  docs/index.md:3 "../../secret.ts" is outside the folder of the guides and that of the site
  docs/index.md:7 "link.ts" is outside the folder of the guides and that of the site
  docs/index.md:12 "../../secret.js" is outside the folder of the guides and that of the site
  docs/index.md:13 "./link.js" is outside the folder of the guides and that of the site
  docs/index.md:14 "/etc/hosts?raw" is outside the folder of the guides and that of the site`);
  });
});

describe('build --check', () => {
  const page = (root: string) => readFileSync(join(root, 'dist/index.html'), 'utf8');
  const checked = (html: string) =>
    [...html.matchAll(/<span class="checked">.*?<\/svg>(.*?)<\/span>/g)].map(([, text]) => text);

  it('says under an example what it was checked with, and only then', async () => {
    const version = (name: string) =>
      JSON.parse(readFileSync(new URL(`../node_modules/@brishstack/${name}/package.json`, import.meta.url), 'utf8'))
        .version;
    const signal = `import { signal } from '@brishstack/js';\n${BUTTON.replace('Save', '{signal(1)[0]}')}`;
    const root = folder({
      'docs/index.md': `# A\n\n${fence(BUTTON, 'tsx live')}\n${fence(signal, 'tsx live')}\n${fence('export default () => <p>from "react"</p>;', 'tsx live')}\n${fence('export default () => nope;', 'js live check=no')}\n${fence(BUTTON)}`,
    });
    await build(root);
    expect(checked(page(root))).toEqual([]);
    await build(root, 'dist', { check: true });
    expect(checked(page(root))).toEqual([
      `Checked with ui ${version('ui')}`,
      expect.stringMatching(`^Checked with (?:js ${version('js')}, ui|ui ${version('ui')}, js) `),
      expect.stringMatching(/^Checked with typescript \d+\.\d+\.\d+/),
    ]);
  });

  it('stops on a wrong type, and writes nothing', async () => {
    const root = folder({ 'docs/index.md': `# A\n\n${fence('const a: number = "";', 'ts')}` });
    await build(root);
    const before = page(root);
    writeFileSync(join(root, 'docs/index.md'), `# B\n\n${fence('const a: number = "";', 'ts')}`);
    await expect(build(root, 'dist', { check: true })).rejects.toThrow('docs/index.md:4 Type');
    expect(page(root)).toBe(before);
  });
});

it('lets an example without a name import the one block whose path ends so', async () => {
  const files = (more: string) => ({
    'docs/index.md': `# A\n\n${fence('export const cup = 1;', 'ts src/tea/cup.ts')}\n${fence("import { cup } from './cup.js';\nexport default cup;", 'ts')}\n${more}`,
  });
  expect((await check(files(''))).problems).toEqual([]);
  // Which of the two is not known.
  const { problems } = await check(files(fence('export const cup = 2;', 'ts src/b/cup.ts')));
  expect(problems).toEqual([expect.stringMatching(/^docs\/index\.md:8 Cannot find module '\.\/cup\.js'/)]);
});

it('does not tell what cannot be known in JavaScript without types', async () => {
  const list = `import { For, signal } from '@brishstack/js';
import { html, live } from '@brishstack/web/html';
const [names] = signal(['Ada']);
export default () => html\`\${For(live({ each: names }, { children: (name) => html\`<li>\${name}</li>\` }))}\`;`;
  expect((await check({ 'docs/index.md': `# A\n\n${fence(list, 'js')}` })).problems).toEqual([]);
});

describe('blocks that import each other', () => {
  const use = "import { cup } from './cup.js';\nexport default () => <p>{cup.size}</p>;";
  const page = async (root: string) => readFileSync(join(root, 'dist/index.html'), 'utf8');

  it('are not called checked when one of them was not', async () => {
    const files = (info: string) => ({
      'docs/index.md': `# A\n\n${fence("export const cup = { size: 'x' };", `ts cup.ts ${info}`)}\n${fence("export * from './cup.js';", 'ts tray.ts')}\n${fence(use.replace('cup.js', 'tray.js'), 'tsx live')}\n${fence(TEA, 'tsx live')}`,
    });
    const checked = async (root: string) => (await page(root)).match(/Checked with/g)?.length;
    const [some, all] = [folder(files('check=no')), folder(files(''))];
    await build(some, 'dist', { check: true });
    await build(all, 'dist', { check: true });
    expect([await checked(some), await checked(all)]).toEqual([1, 2]);
  });

  it('may be parts of files elsewhere', async () => {
    const text = 'export const cup = { size: 1 };';
    const files = (size: string) => ({
      'docs/index.md': `# A\n\n${fence(text, 'ts cup.ts from=parts/tea.ts')}\n${fence(`${use}\nexport const size: ${size} = cup.size;`, 'tsx live')}`,
      'docs/parts/tea.ts': text,
    });
    expect((await check(files('number'))).problems).toEqual([]);
    expect((await check(files('string'))).problems).toEqual([
      "docs/index.md:10 Type 'number' is not assignable to type 'string'.",
    ]);
  });

  it('tell a mistake once, at its place, and go on with the others', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence('export const cup = ;', 'ts cup.ts')}\n${fence(use, 'tsx live')}\n${fence('const a: string = 1;', 'ts')}\n${fence('const b = (', 'js b.js')}\n${fence("import './b.js';", 'ts')}`,
    });
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatch(/^docs\/index\.md:4 /);
    expect(problems[1]).toBe("docs/index.md:13 Type 'number' is not assignable to type 'string'.");
    expect(problems[2]).toMatch(/^docs\/index\.md:17 /);
  });

  it('may be JavaScript without types, also in a file', async () => {
    const add = 'export const add = (a) => a + 1;';
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence(add, 'js add.js')}\n${fence("import { add } from './add.js';\nimport { more } from './more.js';\nadd(more(1));", 'ts')}`,
      'docs/more.js': add.replace('add', 'more'),
      'docs/b.md': `# B\n\n${fence('export const one = 1;\none.nope;', 'js one.js')}\n${fence("import { one } from './one.js';\none.nope;", 'ts')}`,
    });
    expect(problems).toEqual([
      "docs/b.md:5 Property 'nope' does not exist on type '1'.",
      "docs/b.md:10 Property 'nope' does not exist on type '1'.",
    ]);
  });
});

describe('what the check reads', () => {
  it('are imports, and not what looks like one', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence("// Once: import a from '../../../old.js'\nexport const বই = `import a from '/tea'`;\nimport { w } from '/parts/w.ts';\nexport default () => w;", 'ts live')}\n${fence("/// <reference path='x/../../../../r.d.ts' />\nimport a = require('../../a');\ntype B = import('../../b').B;\nexport * from '../../c.js';", 'ts')}`,
      'parts/w.ts': 'export const w = 1;',
    });
    expect(problems.map((each) => each.replace(/ is outside.*/, ''))).toEqual([
      'docs/index.md:11 "x/../../../../r.d.ts"',
      'docs/index.md:12 "../../a"',
      'docs/index.md:13 "../../b"',
      'docs/index.md:14 "../../c.js"',
    ]);
  });

  it('tells `never` in JavaScript, but for an empty list', async () => {
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence("/** @type {(x: never) => void} */\nconst stop = () => {};\nstop('x');", 'js')}\n${fence('/** @template T @param {T[]} list @param {(add: T) => void} use */\nconst each = (list, use) => use;\n/** @type {(list: readonly never[]) => void} */\nconst empty = () => {};\nempty([1]);\nempty([]);', 'js')}`,
    });
    expect(problems).toEqual([
      "docs/index.md:6 Argument of type '\"x\"' is not assignable to parameter of type 'never'.",
    ]);
  });

  it('is told without the place of the site on this computer', async () => {
    const { root, text } = await check({
      'docs/index.md': `# A\n\n${fence("import tea from 'tea';\nimport cup from './cup.js';\nexport default () => [tea, cup];", 'ts')}`,
      'docs/cup.ts': 'const cup = 1;',
      'node_modules/tea/package.json': '{"name":"tea","version":"1.0.0","main":"index.js"}',
      'node_modules/tea/index.js': 'module.exports = 1;',
    });
    expect(text).toContain("'node_modules/tea/index.js'");
    expect(text).toContain("'docs/cup.ts' is not a module");
    expect(text).not.toContain(basename(root));
  });
});

it('leaves nothing behind when it is ended', async () => {
  const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
  const before = process.listenerCount('SIGINT');
  const temp = folder();
  const root = folder({ 'docs/index.md': `# A\n\n${fence('const a = 1;', 'ts')}` });
  vi.stubEnv('TMPDIR', temp);
  try {
    const checking = runCli(['check'], { cwd: root, print: () => {}, error: () => {} });
    await expect.poll(() => readdirSync(temp)).toHaveLength(1);
    process.emit('SIGINT', 'SIGINT');
    expect(readdirSync(temp)).toEqual([]);
    expect(kill).toHaveBeenCalledWith(process.pid, 'SIGINT');
    await checking;
    expect(process.listenerCount('SIGINT')).toBe(before);
  } finally {
    vi.unstubAllEnvs();
    kill.mockRestore();
  }
});

describe('what an example means', () => {
  it('is without the lines that are to be taken out', async () => {
    const change = 'export const cups: number = 1;\nexport const cups: number = 2;\nexport default () => cups;';
    expect(
      await check({
        'docs/index.md': `# A\n\n${fence(change, 'ts live remove=1 add=2')}\n${fence(change, 'ts live from=a.ts remove=1 add=2')}`,
        'docs/a.ts': change.replace(/.*\n/, ''),
      }),
    ).toMatchObject({ problems: [], code: 0 });
  });

  it('may use styles and pictures', async () => {
    const use =
      "import './tea.css';\nimport leaf from './leaf.svg';\nimport text from './tea.txt?raw';\nexport default () => <img src={leaf} alt={text} />;";
    const { problems } = await check({
      'docs/index.md': `# A\n\n${fence(use, 'tsx live')}\n${fence(use, 'jsx')}\n${fence('const env: string = import.meta.env.MODE;', 'ts')}`,
      'docs/tea.css': '',
      'docs/leaf.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'docs/tea.txt': 'Tea',
    });
    expect(problems).toEqual([]);
  });

  it('may be the package itself that the guides are of', async () => {
    const use =
      "import { tea } from '@me/tea';\nexport const minutes: number = tea.minutes;\nexport default () => minutes;";
    const files = (minutes: string) => ({
      'package.json':
        '{"name":"@me/tea","version":"1.2.0","type":"module","exports":{"types":"./tea.d.ts","default":"./tea.js"}}',
      'tea.js': 'export const tea = { minutes: 3 };',
      'tea.d.ts': `export declare const tea: { minutes: ${minutes} };`,
      'docs/index.md': `# A\n\n${fence(use, 'ts live')}`,
    });
    expect(await check(files('number'))).toMatchObject({ problems: [], code: 0 });
    expect((await check(files('string'))).problems).toEqual([
      "docs/index.md:5 Type 'string' is not assignable to type 'number'.",
    ]);
  });
});
