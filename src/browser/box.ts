// What the box for searching does, loaded when it is first opened.
import { openIndex, type PageData, search } from '../search/search.js';
import { isCommandK } from './keys.js';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') =>
  Object.assign(document.createElement(tag), { textContent: text });

/** Searches while someone types, also what was typed before this was loaded. */
export function start(box: HTMLDialogElement, data: PageData[]): void {
  const input = box.querySelector('input')!;
  const list = box.querySelector<HTMLElement>('[role="listbox"]')!;
  const told = box.querySelector<HTMLElement>('[role="status"]')!;
  const { lang } = document.documentElement;
  const index = openIndex(data);
  let links: HTMLAnchorElement[] = [];
  let current = 0;

  const choose = (at: number) => {
    links[current]?.setAttribute('aria-selected', 'false');
    current = at;
    links[at]!.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', links[at]!.id);
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Says how many there are, once the typing stops: a screen reader would begin again with each letter. */
  const tell = (total: number, isPart: boolean) => {
    const { results, best, none, part } = told.dataset;
    const count = (value: number) => value.toLocaleString(lang);
    const text = (!input.value.trim() ? '' : !total ? none! : isPart ? part! : total > links.length ? best! : results!)
      .replace(':count', count(total))
      .replace(':shown', count(links.length));
    clearTimeout(timer);
    if (told.textContent === text) return;
    told.textContent = '';
    timer = setTimeout(() => {
      told.textContent = text;
    }, 400);
  };

  const run = () => {
    const { results, total, some } = search(index, input.value, lang);
    links = results.map(({ title, heading, href, text, code, language }, at) => {
      const link = make('a');
      Object.assign(link, { href, id: `search:${at + 1}`, className: 'hit', role: 'option', tabIndex: -1 });
      if (language) link.lang = language;
      const short = make(code ? 'code' : 'span');
      short.append(...text.map(([part, marked]) => (marked ? make('mark', part) : part)));
      link.append(make('b', heading ? `${title}, ${heading}` : title), short);
      link.setAttribute('aria-selected', 'false');
      // Not when the list moves below a pointer that stands still.
      link.addEventListener('pointermove', () => current !== at && choose(at));
      return link;
    });
    list.replaceChildren(...links);
    list.scrollTop = 0;
    list.hidden = !links.length;
    input.setAttribute('aria-expanded', String(!!links.length));
    input.removeAttribute('aria-activedescendant');
    current = 0;
    if (links.length) choose(0);
    // The line that says so stands above them.
    box.toggleAttribute('data-part', some);
    tell(total, some);
  };

  input.addEventListener('input', run);
  input.addEventListener('keydown', (event) => {
    const isCommand = event.ctrlKey || event.metaKey;
    // Not the search of the browser itself.
    if (isCommandK(event)) {
      event.preventDefault();
      input.select();
    }
    // Enter and the arrows are for the letters that are still being put together. Safari only says so by 229.
    if (event.isComposing || event.keyCode === 229 || !links.length) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      choose((current + step + links.length) % links.length);
      links[current]!.scrollIntoView({ block: 'nearest' });
    } else if (event.key !== 'Enter') return;
    else if (isCommand) open(links[current]!.href, '_blank', 'noopener');
    else links[current]!.click();
    event.preventDefault();
  });
  // The page may be this one, or come back with Back. In a new tab, the box stays for the next one.
  list.addEventListener('click', ({ target, ctrlKey, metaKey, shiftKey }) => {
    if ((target as Element).closest('a') && !(ctrlKey || metaKey || shiftKey)) box.close();
  });

  // The keyboard of a phone may stand over the page. What is magnified takes no room away.
  const fill = () => box.style.setProperty('--room', `${visualViewport!.height * visualViewport!.scale}px`);
  visualViewport!.addEventListener('resize', fill);
  fill();

  // The page behind it stays where it is. To hide its scrollbar would move everything on it.
  box.addEventListener(
    'wheel',
    (event) => {
      const scrolls = list.contains(event.target as Node) && list.scrollHeight > list.clientHeight;
      if (!scrolls && !event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );

  let outside = false;
  box.addEventListener('pointerdown', ({ target }) => {
    outside = target === box;
  });
  // Not when a text was selected in the box, and the pointer let go outside.
  box.addEventListener('click', ({ target }) => {
    if (outside && target === box) box.close();
  });
  run();
}
