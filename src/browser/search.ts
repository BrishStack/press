import type { PageData } from '../search/search.js';
import type { start } from './box.js';
import { isCommandK } from './keys.js';
import { hasSingle } from './single.js';

/** What the file at `data-search` has: `box.ts`, and the guides in the language of the page. */
interface SearchFile {
  start: typeof start;
  default: PageData[];
}

/**
 * Where keys are for something else: fields, and examples with what these open outside of the text. The long boxes of
 * the page itself, in the text and at its side, have a role too.
 */
export const TAKEN = 'input,textarea,select,[contenteditable],[data-live],[role]:not(main *,.side *)';

/**
 * Opens the box for searching, from its button or with a key. All that it does then is loaded on first use, and reads
 * what was typed until it is there. This part is in the script of every page, so it is as small as it can be.
 */
export function search(): void {
  const find = () => document.querySelector<HTMLDialogElement>('.press-search');
  // The page may have a part of its own in place of ours.
  if (!find()) return;
  let tries = 0;
  /** The box that has its guides. Without a reload, another language brings another one. */
  let loaded: Element | undefined;
  const open = async () => {
    const box = find()!;
    const input = box.querySelector('input')!;
    if (!box.open) box.showModal();
    input.focus();
    input.select();
    if (loaded === box) return;
    loaded = box;
    box.dataset.state = 'waiting';
    // A browser may remember that an address failed, so each try has its own.
    const url = `${document.querySelector<HTMLElement>('[data-search]')!.dataset.search}?${tries++}`;
    try {
      const file: SearchFile = await import(/* @vite-ignore */ url);
      file.start(box, file.default);
      box.dataset.state = 'ready';
    } catch {
      loaded = undefined;
      box.dataset.state = 'failed';
    }
  };

  // The one at the top, and the one in the box to try again.
  addEventListener('click', ({ target }) => {
    const button = (target as Element).closest<HTMLElement>('[data-search-button]');
    // Not every browser does this by itself, and the focus comes back to it later.
    button?.focus();
    if (button) open();
  });
  addEventListener('keydown', (event) => {
    // Some keyboards write a / with AltGr, which is Ctrl and Alt in Windows.
    const isSlash = event.key === '/' && !event.metaKey && (!event.ctrlKey || event.altKey);
    if (!((isSlash && hasSingle()) || isCommandK(event)) || event.defaultPrevented) return;
    if ((event.composedPath()[0] as Element).closest(TAKEN)) return;
    event.preventDefault();
    open();
  });
}
