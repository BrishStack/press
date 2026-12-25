// What a reader loads with every page: the script and the style of the sample site, gzipped (level 9), and the
// largest page of it. Then what a page with one live Button loads more, or in place of those, and what the search loads
// when it is first opened. Each line of size-budget.json has a budget; one over it fails.
//
//   npm run build && npm run size
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from '../dist/build/index.js';
import { drawScript } from '../dist/build/script.js';

const budgets = JSON.parse(readFileSync(new URL('../size-budget.json', import.meta.url), 'utf8'));
const BUTTON = `# Button

\`\`\`tsx live
import { Button } from '@brishstack/ui/button';

export default () => <Button variant="primary">Save</Button>;
\`\`\`
`;
const temp = mkdtempSync(join(tmpdir(), 'brishstack-press-size-'));
try {
  const out = join(temp, 'out');
  await build(fileURLToPath(new URL('../test/site', import.meta.url)), out);
  mkdirSync(join(temp, 'live/docs'), { recursive: true });
  writeFileSync(join(temp, 'live/docs/index.md'), BUTTON);
  await build(join(temp, 'live'));
  const live = join(temp, 'live/dist/assets');
  const scripts = readdirSync(join(live, 'live')).map((name) => join(live, 'live', name));
  // One file has both.
  const box = join(temp, 'box.js');
  writeFileSync(box, await drawScript('box'));
  const search = readdirSync(join(out, 'assets')).find((name) => name.startsWith('search-en-'));
  const words = join(temp, 'words.js');
  writeFileSync(words, /^export default .*/m.exec(readFileSync(join(out, 'assets', search), 'utf8'))[0]);
  const places = {
    'the script of the search': [box],
    'the words of the sample in English': [words],
    'the scripts of one live Button': [join(live, 'live.js'), ...scripts],
    'the style of one live Button': [join(live, 'live.css')],
  };
  for (const { file, budget } of budgets) {
    const size = (places[file] ?? [join(out, file)])
      .map((path) => gzipSync(readFileSync(path), { level: 9 }).length)
      .reduce((sum, each) => sum + each);
    if (size > budget) process.exitCode = 1;
    console.log(`${file}: ${size} B gzip, budget ${budget} B: ${size > budget ? 'FAIL' : 'PASS'}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
