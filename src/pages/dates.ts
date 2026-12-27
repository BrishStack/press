import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const git = (folder: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'core.quotepath=off', '-C', folder, ...args], {
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

/**
 * The day of the last commit of each file in a folder, such as `2026-03-04`. None without git, and none in a copy
 * with only the newest commits: there every file seems to be as new as the oldest of them.
 */
export function commitDays(folder: string): Map<string, string> {
  const days = new Map<string, string>();
  try {
    if (git(folder, 'rev-parse', '--is-shallow-repository').trim() !== 'false') return days;
    let day = '';
    for (const line of git(folder, 'log', '--format=/%cs', '--name-only', '--relative', '--', '.').split('\n')) {
      // No name of a file starts with a `/` here.
      if (line.startsWith('/')) day = line.slice(1);
      else if (line && !days.has(resolve(folder, line))) days.set(resolve(folder, line), day);
    }
  } catch {
    // No git, no repository, or no commit yet: then nothing is known.
  }
  return days;
}
