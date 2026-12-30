const KEY = 'press-one-key';
let isOff = false;

/** Whether `/` and F do something. They can be turned off: who speaks to the computer may press them by accident. */
export const hasSingle = (): boolean => {
  try {
    isOff = localStorage.getItem(KEY) === 'off';
  } catch {
    // Storage is off: the choice holds for this page.
  }
  return !isOff;
};

/** Says on the page which of the keys there are. A move without a reload may bring new places for it. */
export function showSingle(): void {
  const on = hasSingle();
  document.documentElement.toggleAttribute('data-one-key-off', !on);
  for (const box of document.querySelectorAll<HTMLInputElement>('[data-one-key]')) box.checked = on;
  document
    .querySelector('header [data-search-button]')
    ?.setAttribute('aria-keyshortcuts', `${on ? '/ ' : ''}Control+K Meta+K`);
  const field = document.querySelector('.side .find input');
  if (on) field?.setAttribute('aria-keyshortcuts', 'F');
  else field?.removeAttribute('aria-keyshortcuts');
}

/** The choice in the box for searching. */
export function single(): void {
  showSingle();
  addEventListener('change', ({ target }) => {
    const box = target as HTMLInputElement;
    if (!box.matches('[data-one-key]')) return;
    isOff = !box.checked;
    try {
      localStorage.setItem(KEY, isOff ? 'off' : 'on');
    } catch {}
    showSingle();
  });
  // Chosen in another tab, or on another page before Back brought this one again.
  addEventListener('storage', showSingle);
  addEventListener('pageshow', showSingle);
}
