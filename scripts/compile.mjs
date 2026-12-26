#!/usr/bin/env node
// Compiles the sources to `dist`, after `tsc` has written the types there. As `bsc` does, but for a server: the parts
// of the theme become strings of HTML, since no browser ever draws them.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '@brishstack/compiler';

const [from, to] = ['../src', '../dist'].map((path) => fileURLToPath(new URL(path, import.meta.url)));
for (const name of readdirSync(from, { recursive: true })) {
  if (!/\.tsx?$/.test(name)) continue;
  const filename = join(from, name);
  const target = join(to, name.replace(/tsx?$/, 'js'));
  const { code } = transform(readFileSync(filename, 'utf8'), { filename, generate: 'server', stripTypes: true });
  mkdirSync(dirname(target), { recursive: true });
  // The command must be one that may run, for a site beside this folder that links to it.
  writeFileSync(target, `${code}\n`, { mode: name === 'cli.ts' ? 0o755 : 0o644 });
}
