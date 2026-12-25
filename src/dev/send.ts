import { type Dirent, readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { decode, toAddress } from '../address.js';
import type { Files } from '../build/write.js';

const TYPES: Record<string, string> = {
  ...{ html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', txt: 'text/plain' },
  md: 'text/markdown',
  ...{ json: 'application/json', map: 'application/json', webmanifest: 'application/manifest+json' },
  ...{ xml: 'application/xml', pdf: 'application/pdf', wasm: 'application/wasm' },
  ...{ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' },
  ...{ avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon' },
  ...{ woff: 'font/woff', woff2: 'font/woff2', mp4: 'video/mp4', webm: 'video/webm' },
};
/** By the end of a name. Texts are all written in UTF-8. */
function typeOf(path: string): string {
  const end = extname(path).slice(1).toLowerCase();
  const type = Object.hasOwn(TYPES, end) ? TYPES[end]! : 'application/octet-stream';
  return /^text|json$|xml$/.test(type) ? `${type}; charset=utf-8` : type;
}

/** Sends one text or file. A browser asks for it again each time, since it may have changed. */
export function send(response: ServerResponse, status: number, type: string, body: string | Uint8Array): void {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
}

type Answer = (request: IncomingMessage, response: ServerResponse, next: () => void) => unknown;

/** Keeps to itself what went wrong: Vite would send the stack, with paths of this computer. */
export const guard =
  (answer: Answer): Answer =>
  async (request, response, next) => {
    try {
      await answer(request, response, next);
    } catch {
      if (response.headersSent) response.destroy();
      else send(response, 500, 'text/plain; charset=utf-8', 'Something went wrong');
    }
  };

/** What is in a folder. Nothing, when it is gone or cannot be read, as while a build runs. */
function list(folder: string): Dirent[] {
  try {
    return readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Every file in a folder that a server may send: nothing hidden, and no symbolic links, which could lead out. */
export function readFiles(folder: string, below = '', files: Files = new Map()): Files {
  // Not `recursive`: that follows links to folders.
  for (const entry of list(join(folder, below))) {
    if (entry.name.startsWith('.')) continue;
    const path = below + entry.name;
    if (entry.isDirectory()) readFiles(folder, `${path}/`, files);
    else if (entry.isFile()) files.set(path, { copy: join(folder, path) });
  }
  return files;
}

/**
 * Answers as a plain web server does. An address is only looked up among the files, and never made into a path, so
 * nothing else can be reached. `change` gets the last word on a page.
 */
export function sendFile(
  { method, url = '/' }: IncomingMessage,
  response: ServerResponse,
  { base, files }: { base: string; files: Files },
  change = (html: string) => html,
): void {
  if (method !== 'GET' && method !== 'HEAD') return void send(response, 405, 'text/plain', 'Only GET and HEAD');
  const [, address = '', query = ''] = /^([^?]*)(.*)$/s.exec(url)!;
  const [path, root] = [decode(address), decode(base)];
  const name = path.startsWith(root) ? path.slice(root.length).replace(/(^|\/)$/, '$1index.html') : undefined;

  const folder = `${path}/`;
  if (!path.endsWith('/') && folder.startsWith(root) && files.has(`${folder.slice(root.length)}index.html`))
    return void response.writeHead(301, { location: toAddress(folder) + query, 'cache-control': 'no-cache' }).end();

  const read = (file: string) => {
    const content = files.get(file);
    if (!content) return undefined;
    try {
      const body = 'text' in content ? content.text : readFileSync(content.copy);
      return file.endsWith('.html') ? change(String(body)) : body;
    } catch {
      // It went away a moment ago.
      return undefined;
    }
  };
  const body = name === undefined ? undefined : read(name);
  if (body !== undefined) send(response, 200, typeOf(name!), body);
  else send(response, 404, typeOf('404.html'), read('404.html') ?? 'Not found');
}
