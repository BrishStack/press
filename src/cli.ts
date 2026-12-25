#!/usr/bin/env node
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build, check } from './build/index.js';
import { dev, type Served } from './dev/index.js';
import { preview } from './dev/preview.js';
import { explain } from './fail.js';
import { init } from './init.js';

export interface Context {
  cwd: string;
  print: (text: string) => void;
  error: (text: string) => void;
}

const usage = `bspress, the command of @brishstack/press

  bspress init                      make a small site in this folder, to start from
  bspress dev                       show the site while you write
  bspress build [--out <folder>]    make the site, in dist or another folder
  bspress check                     look for mistakes in the guides and their examples
  bspress preview [--out <folder>]  show the site that build made

build also takes --check: it then makes the site only when check finds nothing.
dev and preview also take --port <number>, and --host <address> to show it to other computers.`;

/** The options of each command. */
const COMMANDS: Record<string, string[]> = {
  init: [],
  dev: ['port', 'host'],
  build: ['out', 'check'],
  check: [],
  preview: ['out', 'port', 'host'],
};

/** Runs a command. Gives the code to end with, or the server that goes on. */
export async function runCli(args: string[], { cwd, print, error }: Context): Promise<number | Served> {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...{ out: { type: 'string' }, port: { type: 'string' }, host: { type: 'string' } },
        ...{ help: { type: 'boolean', short: 'h' }, check: { type: 'boolean' } },
      },
    });
    const [command, ...rest] = positionals;
    if (values.help || !command) {
      print(usage);
      return 0;
    }
    if (!Object.hasOwn(COMMANDS, command)) throw new Error(`There is no command "${command}".\n\n${usage}`);
    if (rest.length) throw new Error(`"${rest[0]}" is one word too many.\n\n${usage}`);
    for (const name of Object.keys(values))
      if (!COMMANDS[command]!.includes(name)) throw new Error(`"${command}" has no --${name}.\n\n${usage}`);
    const { out = 'dist', host = 'localhost', port: given = command === 'dev' ? '5173' : '4173' } = values;
    const port = Number(given);
    if (!/^\d+$/.test(given) || port > 65_535) throw new Error('--port needs a number up to 65535');
    if (!out) throw new Error('--out needs the name of a folder');
    if (!host) throw new Error('--host needs an address, such as 0.0.0.0');

    if (command === 'init') {
      const { files, next } = init(cwd);
      print(`Made ${files.join(', ')}\nNext:\n${next.map((line) => `  ${line}`).join('\n')}`);
      return 0;
    }
    const start = performance.now();
    const seconds = () => ((performance.now() - start) / 1000).toFixed(1);
    const count = (many: number, name: string) => `${many} ${name}${many === 1 ? '' : 's'}`;
    if (command === 'check') {
      const { pages, examples } = await check(cwd);
      print(`Checked ${count(pages, 'page')} and ${count(examples, 'example')}: no problems (${seconds()} s)`);
      return 0;
    }
    if (command === 'build') {
      const { pages, scriptHash } = await build(cwd, out, { check: values.check ?? false });
      print(`Built ${count(pages, 'page')} in ${out} (${seconds()} s)`);
      print(`For a Content Security Policy: script-src 'self' ${scriptHash}`);
      return 0;
    }
    const server =
      command === 'dev' ? await dev(cwd, { port, host, print, error }) : await preview(cwd, out, { port, host });
    if (port && !server.urls.some((url) => Number(new URL(url).port || 80) === port))
      print(`Port ${port} is taken, so this is the next free one.`);
    print(`The site is at ${server.urls.join(' and ')}\nCtrl+C ends it.`);
    return server;
  } catch (reason) {
    error(explain(reason, cwd));
    return 1;
  }
}

/* v8 ignore start */
// npm runs the command through a link, so compare the file it leads to.
const script = process.argv[1];
if (script && existsSync(script) && realpathSync(script) === fileURLToPath(import.meta.url)) {
  const result = await runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    print: (text) => console.log(text),
    error: (text) => console.error(text),
  });
  if (typeof result === 'number') process.exitCode = result;
}
/* v8 ignore stop */
