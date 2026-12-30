import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { build } from '../src/build/index.js';
import { folder, settings } from './folder.js';

// Whole sites, which takes a busy computer long.
vi.setConfig({ testTimeout: 20_000 });

const beside = fileURLToPath(new URL('../..', import.meta.url));
const names = ['js', 'css', 'primitives', 'ui', 'router'];

describe('real guides', () => {
  it('of press itself build', async () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const { pages } = await build(root, join(folder(), 'out'));
    expect(pages).toBe(6);
  });

  // Only where the other repositories are checked out beside this one.
  it.skipIf(!names.every((name) => existsSync(join(beside, name, 'docs'))))('of BrishStack build', async () => {
    const root = folder({
      'press.config.js': settings({
        title: 'BrishStack',
        sources: names.map((name) => ({
          from: join(beside, name, 'docs'),
          at: `/${name}`,
          edit: `https://github.com/BrishStack/${name}/edit/main/docs/:path`,
        })),
      }),
    });
    const { pages } = await build(root);
    expect(pages).toBeGreaterThanOrEqual(152);
  });
});
