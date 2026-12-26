import { connect } from 'node:net';
import { fail } from '../fail.js';

/** A browser that is asked for `localhost` goes to either of these. */
const LOCALHOST = ['127.0.0.1', '::1'];
/** The hosts that are shown as `localhost`. */
const SHOWN = ['localhost', '0.0.0.0', '::'];

/** Whether a program listens there. One that says nothing for a while is none. */
const answers = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ port, host, timeout: 500 });
    const end = (does: boolean) => {
      socket.destroy();
      resolve(does);
    };
    socket
      .on('connect', () => end(true))
      .on('error', () => end(false))
      .on('timeout', () => end(false));
  });

/**
 * The first port from this one on that no other program has on either address of `localhost`. Vite only sees one that
 * has the address it takes itself: people could then see the other program in place of the site.
 */
export async function freePort(port: number, host: string): Promise<number> {
  if (!port || !SHOWN.includes(host)) return port;
  for (let at = port; at <= 65_535; at++)
    if (!(await Promise.all(LOCALHOST.map((each) => answers(at, each)))).includes(true)) return at;
  return fail(`no port from ${port} on is free. Give another one with --port`);
}
