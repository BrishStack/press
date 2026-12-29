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
  // The page itself in a long side list.
  const current = document.querySelector<HTMLElement>('.side [aria-current="page"].row');
  const side = current?.closest<HTMLElement>('.menu');
  if (side && side.scrollHeight > side.clientHeight)
    side.scrollTop = current!.getBoundingClientRect().top - side.getBoundingClientRect().top - side.clientHeight / 2;
}
