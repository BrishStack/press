import { defineConfig } from 'vitest/config';
import brishstack from '../js/packages/compiler/src/vite.ts';

// Two kinds of projects, both in Node:
//   node               logic, and whole sites as files (test/*.test.ts);
//   browser (<name>)   test/browser/: builds the sample site, and opens it in a real browser as a reader would, also
//                      with JavaScript off.
// `npm test` runs node; `npm run test:browser` the browsers (once: `npx playwright install chromium firefox webkit`).
export default defineConfig({
  // The theme is drawn on a server only.
  plugins: [brishstack({ generate: 'server' })],
  test: {
    environment: 'node',
    // A settings file is run by Node itself: its parts and the theme must share one copy of BrishStack's packages.
    server: { deps: { external: [/\/js\/packages\/(?!compiler)/, /\/(?:icons|css)\/dist\//] } },
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // It runs in the browser only, where the tests of test/browser/ try each part of it.
      exclude: ['src/browser/**'],
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      // Raised as the code grows: a change that drops coverage fails `npm run coverage`.
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 95 },
    },
    projects: [
      { extends: true, test: { name: 'node', include: ['test/*.test.ts'] } },
      ...['chromium', 'firefox', 'webkit'].map((browser) => ({
        extends: true as const,
        test: {
          name: `browser (${browser})`,
          include: ['test/browser/*.test.ts'],
          provide: { browser },
          testTimeout: 20_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      })),
    ],
  },
});
