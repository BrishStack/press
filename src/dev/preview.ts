import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { preview as startVite } from 'vite';
import { realPath } from '../address.js';
import { type Files, MARK, readMade } from '../build/write.js';
import { readConfig } from '../config/index.js';
import { fail } from '../fail.js';
import { type ServeOptions, type Served, urlsOf, viteOptions } from './index.js';
import { cannotListen, freePort } from './port.js';
import { guard, readFiles, sendFile } from './send.js';

/** Shows a built site as a web server would. A new build is seen at once. */
export async function preview(folder: string, out: string, { port, host }: ServeOptions): Promise<Served> {
  const { base } = await readConfig(folder);
  const site = realPath(resolve(folder, out));
  if (!existsSync(join(site, MARK))) fail(`there is no site in "${out}" yet. Make it with: bspress build`);
  const server = await startVite({
    ...viteOptions,
    preview: { port: await freePort(port, host), host },
    plugins: [
      {
        name: 'press',
        configurePreviewServer: ({ middlewares }) =>
          void middlewares.use(
            guard((request, response) => {
              // What press made in a hidden folder is a part of the site too.
              const files: Files = new Map([...readFiles(site), ...readMade(site)]);
              sendFile(request, response, { base, files });
            }),
          ),
      },
    ],
  }).catch((reason: unknown) => cannotListen(reason, { port, host }));
  return { urls: urlsOf(server, base), close: () => server.close() };
}
