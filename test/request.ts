import { request } from 'node:http';

export interface Reply {
  status: number;
  type: string | undefined;
  location: string | undefined;
  body: string;
}

/** Asks a server for exactly this path. `fetch` would tidy up a `..` in it. */
export function ask(site: string, path: string, { method = 'GET', headers = {} } = {}): Promise<Reply> {
  const { hostname, port } = new URL(site);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path, method, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8').on('data', (part) => (body += part));
      const { statusCode, headers: got } = response;
      const reply = { status: statusCode!, type: got['content-type'], location: got.location };
      response.on('end', () => resolve({ ...reply, body }));
    })
      .on('error', reject)
      .end();
  });
}
