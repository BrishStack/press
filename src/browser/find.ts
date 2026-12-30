import { say } from './say.js';
import { TAKEN } from './search.js';
import { hasSingle } from './single.js';

const FIELD = '.side .find input';
/** "date picker" finds DatePicker. */
const plain = (text: string) => text.toLowerCase().replace(/[\s-]/g, '');

/** Leaves the pages in the side list whose name has what was typed. */
function filter(field: HTMLInputElement): void {
  const side = field.closest('.side')!;
  let all = 0;
  for (const group of side.querySelectorAll<HTMLElement>('.group')) {
    let shown = 0;
    for (const item of group.querySelectorAll('li')) {
      item.hidden = !plain(item.textContent).includes(plain(field.value));
      if (!item.hidden) shown++;
    }
    group.hidden = !shown;
    const count = group.querySelector('.count');
    if (count) count.textContent = shown.toLocaleString(document.documentElement.lang);
    all += shown;
  }
  const none = side.querySelector<HTMLElement>('.none')!;
  none.hidden = all > 0;
  if (!all) say(none.textContent);
}

/** The field above a long side list. It listens on the window: a move without a reload brings a new field. */
export function find(): void {
  addEventListener('input', ({ target }) => {
    if ((target as Element).matches(FIELD)) filter(target as HTMLInputElement);
  });
  addEventListener('keydown', (event) => {
    const { key, isComposing } = event;
    const target = event.composedPath()[0] as Element;
    const field = document.querySelector<HTMLInputElement>(FIELD);
    if (!field || isComposing || event.defaultPrevented) return;
    if (target === field) {
      if (key === 'Escape') {
        field.value = '';
        filter(field);
      } else if (key === 'Enter' && field.value)
        field.closest('.side')!.querySelector<HTMLElement>('li:not([hidden]) > .row')?.click();
    } else if (/^f$/i.test(key) && !event.metaKey && !event.ctrlKey && !event.altKey && !target.closest?.(TAKEN)) {
      // On a phone it is in a closed menu.
      if (!field.offsetParent || !hasSingle()) return;
      event.preventDefault();
      field.focus();
    }
  });
}
