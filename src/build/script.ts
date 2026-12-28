import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** In the sources of press it is TypeScript, in the package JavaScript. */
const entry = (name: string) =>
  fileURLToPath(new URL(`../browser/${name}${import.meta.url.slice(-3)}`, import.meta.url));

const shared = new Map<string, Promise<string>>();

/**
 * A browser script in one small file: `index` for every page, `live` for one with live examples, `box` for searching,
 * `soft` for opt-in client-side soft navigation. It is the same for every site.
 */
export function drawScript(name: 'index' | 'live' | 'box' | 'soft'): Promise<string> {
  const made = shared.get(name) ?? bundle(entry(name));
  shared.set(name, made);
  return made;
}

const bundle = (input: string): Promise<string> =>
  build({
    configFile: false,
    envFile: false,
    publicDir: false,
    // Else it runs the PostCSS settings that it finds.
    css: { postcss: {} },
    logLevel: 'silent',
    build: {
      write: false,
      modulePreload: false,
      target: 'es2022',
      // What `box` exports is for the other two, which load it by its address.
      rolldownOptions: { input, preserveEntrySignatures: 'strict' },
    },
  }).then((result) => {
    const [bundle] = [result].flat() as { output: { type: string; code?: string }[] }[];
    return bundle!.output.find(({ type }) => type === 'chunk')!.code!;
  });
