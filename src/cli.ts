#!/usr/bin/env node
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from './build/index.js';

export interface Context {
  cwd: string;
  print: (text: string) => void;
  error: (text: string) => void;
}

const usage = `bspress, the command of @brishstack/press

  bspress build [--out <folder>]   make the site, in dist or another folder`;

/** Runs a command, and gives the code to end with. */
export async function runCli(args: string[], { cwd, print, error }: Context): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { out: { type: 'string', default: 'dist' }, help: { type: 'boolean', short: 'h' } },
    });
    const [command, ...rest] = positionals;
    if (values.help || !command) {
      print(usage);
      return 0;
    }
    if (command !== 'build') throw new Error(`There is no command "${command}".\n\n${usage}`);
    if (rest.length) throw new Error(`"${rest[0]}" is one word too many.\n\n${usage}`);
    if (!values.out) throw new Error('--out needs the name of a folder');
    const start = performance.now();
    const { pages, scriptHash } = await build(cwd, values.out);
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    print(`Built ${pages} ${pages === 1 ? 'page' : 'pages'} in ${values.out} (${seconds} s)`);
    print(`For a Content Security Policy: script-src 'self' ${scriptHash}`);
    return 0;
  } catch (reason) {
    error((reason as Error).message);
    return 1;
  }
}

/* v8 ignore start */
// npm runs the command through a link, so compare the file it leads to.
const script = process.argv[1];
if (script && existsSync(script) && realpathSync(script) === fileURLToPath(import.meta.url))
  process.exitCode = await runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    print: (text) => console.log(text),
    error: (text) => console.error(text),
  });
/* v8 ignore stop */
