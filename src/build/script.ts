import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** The script that every page loads. In the sources of press it is TypeScript, in the package JavaScript. */
const ENTRY = fileURLToPath(new URL(`../browser/index${import.meta.url.slice(-3)}`, import.meta.url));

let shared: Promise<string> | undefined;

/** The browser script in one small file. It is the same for every site. */
export const drawScript = (): Promise<string> =>
  (shared ??= build({
    configFile: false,
    envFile: false,
    publicDir: false,
    // Else it runs the PostCSS settings that it finds.
    css: { postcss: {} },
    logLevel: 'silent',
    build: { write: false, modulePreload: false, target: 'es2022', rolldownOptions: { input: ENTRY } },
  }).then((result) => {
    const [bundle] = [result].flat() as { output: { type: string; code?: string }[] }[];
    return bundle!.output.find(({ type }) => type === 'chunk')!.code!;
  }));
