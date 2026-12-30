/** Keeps the section that is read in the links to other languages, where that page has the same ones. */
export function follow(): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-same]')) link.hash = location.hash;
}

/** Menus open by themselves, as `<details>`. This closes them: with Escape, and with a press elsewhere. */
export function menus(): void {
  const open = () => document.querySelectorAll<HTMLDetailsElement>('details.menu[open]');
  addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape') return;
    for (const menu of open()) {
      if (menu.contains(document.activeElement)) menu.querySelector('summary')!.focus();
      menu.open = false;
    }
  });
  addEventListener('click', ({ target }) => {
    // A link to a section leads below the menu it is in.
    const leads = (target as Element).closest('a[href^="#"]');
    for (const menu of open()) if (leads || !menu.contains(target as Node)) menu.open = false;
  });
  addEventListener('hashchange', follow);
  follow();
  // On a phone, the list has its size only when its menu is open. This event does not bubble.
  document.addEventListener(
    'toggle',
    ({ target }) => {
      const menu = target as HTMLDetailsElement;
      if (!menu.open || !menu.matches('.side .menu')) return;
      show();
      // Below a high header, the end of the list may be under the window.
      menu.querySelector('.row[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
    },
    true,
  );
  show();
}

/** Moves a long side list to this place, or to the page itself when that would not be in sight. */
export function show(top = 0): void {
  const row = document.querySelector('.side .row[aria-current="page"]');
  // On a wide screen the menu scrolls, on a narrow one the box in it.
  for (const list of document.querySelectorAll('.side .menu, .side .menu > div')) {
    if (!row || list.scrollHeight <= list.clientHeight) continue;
    list.scrollTop = top;
    const from = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    // The field to find a page covers the first part. Under a notice, the last part is below the window.
    if (from < 70 || from > list.clientHeight - 80) list.scrollTop += from - list.clientHeight / 2;
  }
}
