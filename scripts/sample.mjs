#!/usr/bin/env node
// Builds the sample site in test/site, and shows it: `npm run build && npm run sample`.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../dist/build/index.js';
import { serve } from '../test/serve.ts';

const root = fileURLToPath(new URL('../test/site', import.meta.url));
await build(root);
const { url } = await serve(join(root, 'dist'), '/tea-shop/', { port: Number(process.env.PORT ?? 5173) });
console.log(`The sample is open: ${url}`);
