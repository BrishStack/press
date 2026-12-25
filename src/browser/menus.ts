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
    for (const menu of open()) if (!menu.contains(target as Node)) menu.open = false;
  });
  // The page itself in a long side list.
  const current = document.querySelector<HTMLElement>('.side [aria-current="page"].row');
  const side = current?.closest('details');
  if (side && side.scrollHeight > side.clientHeight)
    side.scrollTop = current!.getBoundingClientRect().top - side.getBoundingClientRect().top - side.clientHeight / 2;
}
