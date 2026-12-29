// Sends a built site as a plain web server would, for the sample and the browser tests.
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import type { ConsoleMessage } from 'playwright';

const TYPES: Record<string, string> = {
  ...{ '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' },
};

/** The browser left out the movement between two pages, as when the next one comes quickly. Nothing is lost. */
export const isDropped = (text: string) =>
  /Skipped ViewTransition|Transition was aborted because of invalid state/.test(text);

/** What a page says that is wrong. WebKit fetches pages early over HTTPS only, and says so here each time. */
export const isError = (message: ConsoleMessage) =>
  message.type() === 'error' &&
  !message.text().startsWith('Prefetch request denied: URL must be secure') &&
  !isDropped(message.text());

/**
 * Only for this computer, and by its number: another program may have the same port on the other address of `localhost`.
 * `policy` is a Content Security Policy to send with every page.
 */
export async function serve(folder: string, base: string, { port = 0, policy = '' } = {}) {
  // Nothing but these names is ever read.
  const files = new Set(readdirSync(folder, { recursive: true }).map((name) => `/${name}`.replaceAll('\\', '/')));
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const name = path.startsWith(base) ? path.slice(base.length - 1).replace(/\/$/, '/index.html') : '';
    const file = files.has(name) && extname(name) ? name : '/404.html';
    response.writeHead(file === name ? 200 : 404, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      ...(policy ? { 'content-security-policy': policy } : {}),
    });
    response.end(readFileSync(join(folder, file)));
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`, close: () => server.close() };
}
