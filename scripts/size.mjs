// What a reader loads with every page: the script and the style of the sample site, gzipped (level 9), and the
// largest page of it. Each line of size-budget.json has a budget; one over it fails.
//
//   npm run build && npm run size
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from '../dist/build/index.js';

const budgets = JSON.parse(readFileSync(new URL('../size-budget.json', import.meta.url), 'utf8'));
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-size-'));
try {
  const out = join(temp, 'out');
  await build(fileURLToPath(new URL('../test/site', import.meta.url)), out);
  for (const { file, budget } of budgets) {
    const size = gzipSync(readFileSync(join(out, file)), { level: 9 }).length;
    if (size > budget) process.exitCode = 1;
    console.log(`${file}: ${size} B gzip, budget ${budget} B: ${size > budget ? 'FAIL' : 'PASS'}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
