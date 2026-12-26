import type { PageData } from '../search/search.js';
import type { start } from './box.js';
import { isCommandK } from './keys.js';

/** What the file at `data-search` has: `box.ts`, and the guides in the language of the page. */
interface SearchFile {
  start: typeof start;
  default: PageData[];
}

/**
 * Where keys are for something else: fields, and examples with what these open outside of the text. The long boxes of
 * the page itself, in the text and at its side, have a role too.
 */
const TAKEN = 'input,textarea,select,[contenteditable],[data-live],[role]:not(main *,.side *)';

/**
 * Opens the box for searching, from its button or with a key. All that it does then is loaded on first use, and reads
 * what was typed until it is there. This part is in the script of every page, so it is as small as it can be.
 */
export function search(): void {
  const box = document.querySelector<HTMLDialogElement>('.press-search');
  // The page may have a part of its own in place of ours.
  if (!box) return;
  const input = box.querySelector('input')!;
  let tries = 0;
  let isLoaded = false;
  const open = async () => {
    if (!box.open) box.showModal();
    input.focus();
    input.select();
    if (isLoaded) return;
    isLoaded = true;
    box.dataset.state = 'waiting';
    // A browser may remember that an address failed, so each try has its own.
    const url = `${document.querySelector<HTMLElement>('[data-search]')!.dataset.search}?${tries++}`;
    try {
      const file: SearchFile = await import(/* @vite-ignore */ url);
      file.start(box, file.default);
      box.dataset.state = 'ready';
    } catch {
      isLoaded = false;
      box.dataset.state = 'failed';
    }
  };

  // The one at the top, and the one in the box to try again.
  for (const button of document.querySelectorAll<HTMLElement>('[data-search-button]'))
    button.addEventListener('click', () => {
      // Not every browser does this by itself, and the focus comes back to it later.
      button.focus();
      open();
    });
  addEventListener('keydown', (event) => {
    // Some keyboards write a / with AltGr, which is Ctrl and Alt in Windows.
    const isSlash = event.key === '/' && !event.metaKey && (!event.ctrlKey || event.altKey);
    if (!(isSlash || isCommandK(event)) || event.defaultPrevented) return;
    if ((event.composedPath()[0] as Element).closest(TAKEN)) return;
    event.preventDefault();
    open();
  });
}
