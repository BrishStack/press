import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { type Connect, createServer } from 'vite';
import { isInside, realPath } from '../address.js';
import { drawProblem } from '../build/document.js';
import { createDrawing, type Site } from '../build/index.js';
import type { Files } from '../build/write.js';
import { readConfig, type Settings } from '../config/index.js';
import { explain } from '../fail.js';
import { live } from './live.js';
import { cannotListen, freePort } from './port.js';
import { guard, send, sendFile } from './send.js';

export interface ServeOptions {
  /** The next free one is taken when this one is not. 0 is any free one. */
  port: number;
  /** `localhost` is only this computer. */
  host: string;
}
export interface Served {
  /** Where the site is: first on this computer, then in the network. */
  urls: string[];
  close: () => Promise<void>;
}

/** What both servers tell Vite: nothing of the user's own settings for it, and a folder of ours in place of theirs. */
export const viteOptions = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  configFile: false,
  envFile: false,
  publicDir: false,
  // Else it runs the PostCSS settings that it finds.
  css: { postcss: {} },
  appType: 'custom',
  logLevel: 'error',
} as const;

/** The addresses of the site on a server of Vite that listens. */
export const urlsOf = (
  { resolvedUrls }: { resolvedUrls: { local: string[]; network: string[] } | null },
  base: string,
): string[] => [...resolvedUrls!.local, ...resolvedUrls!.network].map((url) => new URL(base, url).href);

/** The two files that Vite itself sends: its client, and what that imports. As a browser asks for them. */
const VITE = [
  '/@vite/client',
  join('/@fs/', dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'dist/client/env.mjs'),
].map((path) => new URL(path.replaceAll('\\', '/'), 'http://localhost').pathname);

/** Tells whether two sites are the same: by their texts, and by when their pictures were changed. */
function stamp(files: Files): string {
  const hash = createHash('sha1');
  for (const [path, file] of files)
    hash.update(`${path}\0${'text' in file ? file.text : statSync(file.copy).mtimeMs}\0`);
  return hash.digest('hex');
}

/** Shows the site of a folder while its guides are written. Nothing is written to its output folder. */
export async function dev(
  folder: string,
  { port, host, print, error }: ServeOptions & { print: (text: string) => void; error: (text: string) => void },
): Promise<Served> {
  const free = await freePort(port, host);
  // As in a build, guides in there are not read.
  const out = realPath(resolve(folder, 'dist'));
  let settings: Settings | undefined;
  /** In the output, but not in a source that is in there. */
  const isOutput = (path: string) =>
    isInside(out, path) && !settings?.sources.some(({ from }) => isInside(realPath(from), path));
  const server = await createServer({
    ...viteOptions,
    server: {
      port: free,
      host,
      watch: {
        followSymlinks: false,
        // Vite writes the settings as one file for a moment, to run them.
        ignored: (path: string) => isOutput(path) || /\.timestamp-[^\\/]*\.mjs$/.test(path),
      },
    },
    optimizeDeps: { noDiscovery: true },
    // Before all that Vite would send by itself, and after its check of the Host header.
    plugins: [{ name: 'press', configureServer: ({ middlewares }) => void middlewares.use(guard(answer)) }],
  });

  let draw: ((hasNew?: boolean) => Promise<Site>) | undefined;
  /** Whether the settings must be read again. */
  let stale = true;
  /** Whether there are files that were not there the last time. */
  let hasNew = false;
  let files: Files = new Map();
  /** Why there is no site to show, or an empty text. */
  let problem = '';
  /** What is shown now, and how many there were. */
  let shown = '';
  let version = 0;

  const watched = new Set<string>();
  function watch(path: string): void {
    const real = realPath(path);
    if (!watched.has(real)) server.watcher.add(real);
    watched.add(real);
  }
  /** Not a whole folder that a guide links to: it may hold anything. */
  const watchFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isDirectory() || watch(path);

  /** What the watcher told of, and when it was changed as the last drawing began. */
  const touched = new Map<string, number | undefined>();
  const timeOf = (path: string) => statSync(path, { throwIfNoEntry: false })?.mtimeMs;

  async function redraw(isSecond = false): Promise<void> {
    for (const [path, time] of touched) {
      const now = timeOf(path);
      // Another file brought us here before the watcher was asked once more, and the settings are newer than we read.
      if (time !== undefined && time !== now && isSettings(path)) stale = true;
      touched.set(path, now);
    }
    let now: string;
    try {
      if (stale) {
        stale = false;
        draw = undefined;
        settings = await readConfig(folder);
        for (const path of [...settings.sources.map(({ from }) => from), ...settings.files]) watch(path);
        draw = await createDrawing(settings, out, { onOutside: watchFile });
      }
      const drawing = draw!(hasNew);
      hasNew = false;
      const site = await drawing;
      now = stamp(site.files);
      files = site.files;
      if (problem) print('The problem is solved.');
      problem = '';
    } catch (reason) {
      stale ||= !draw;
      // It went away since the folder was read.
      if (!isSecond && (reason as NodeJS.ErrnoException).code === 'ENOENT') {
        stale = true;
        return redraw(true);
      }
      now = stripVTControlCharacters(explain(reason, folder));
      if (now !== problem) error(now);
      problem = now;
    }
    if (now === shown) return;
    shown = now;
    version++;
    // With nobody there, Vite would keep it for the next one, who has the new site already.
    if (server.ws.clients.size) server.ws.send({ type: 'full-reload' });
  }

  let work = Promise.resolve();
  let waiting = false;
  /** Draws the site again soon, once for all changes that come together. */
  function change(): void {
    if (waiting) return;
    waiting = true;
    work = work
      .then(() => wait(20))
      .then(() => {
        waiting = false;
        return redraw();
      });
  }

  function isSettings(path: string): boolean {
    const real = realPath(path);
    return (
      (dirname(real) === realPath(folder) && /^press\.config\./.test(basename(real))) ||
      (settings?.files.some((file) => realPath(file) === real) ?? false)
    );
  }
  let again: NodeJS.Timeout | undefined;
  server.watcher.on('all', (event, path) => {
    // A folder may be that of a source or of a language.
    if (event.endsWith('Dir') || isSettings(path)) stale = true;
    hasNew ||= event === 'add';
    touched.set(path, undefined);
    change();
    // The watcher drops a second change of a file within 50 ms. So look once more when it is quiet.
    clearTimeout(again);
    again = setTimeout(() => {
      const missed = [...touched].filter(([each, time]) => timeOf(each) !== time).map(([each]) => each);
      touched.clear();
      if (missed.some(isSettings)) stale = true;
      if (missed.length) change();
    }, 100);
  });
  // Without these, a mistake that comes later than the settings are read, or a full watcher, would end the server.
  const survive = (reason: unknown) => error(explain(reason, folder));
  server.watcher.on('error', survive);
  process.on('uncaughtException', survive);
  // The client says which site its page is from.
  server.ws.on('press:shown', (seen, client) => {
    if (seen !== version) client.send({ type: 'full-reload' });
  });

  async function answer(request: Connect.IncomingMessage, response: ServerResponse, next: () => void): Promise<void> {
    const path = request.url!.replace(/\?.*$/s, '');
    if (VITE.includes(path)) {
      // Without a question, as it could ask for other things.
      request.url = path;
      return next();
    }
    // What the settings import cannot be watched when they were never read.
    if (stale) change();
    await work;
    const listen = (html: string) => html.replace('</head>', () => `${live(version)}</head>`);
    if (problem) send(response, 500, 'text/html; charset=utf-8', listen(drawProblem(problem)));
    else sendFile(request, response, { base: settings!.base, files }, listen);
  }

  watch(folder);
  change();
  const close = () => {
    clearTimeout(again);
    process.off('uncaughtException', survive);
    return server.close();
  };
  try {
    await work;
    await server.listen();
  } catch (reason) {
    await close();
    cannotListen(reason, { port, host });
  }
  return { urls: urlsOf(server, settings?.base ?? '/'), close };
}
