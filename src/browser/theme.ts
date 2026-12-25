import { say } from './say.js';
import { KEY } from './start.js';

const NAMES = ['device', 'light', 'dark'];

function show(name: string | null): void {
  const root = document.documentElement;
  const theme = NAMES.includes(name!) ? name! : 'device';
  root.classList.remove(...NAMES);
  root.classList.add(theme);
  root.dataset.theme = theme;
}

/** The button goes round: as the device, light, dark. The stylesheet does the rest, also when the device changes. */
export function theme(): void {
  const read = () => {
    try {
      show(localStorage.getItem(KEY));
    } catch {
      // Storage is off: the choice holds for this page.
    }
  };
  document.querySelector<HTMLElement>('[data-theme-button]')?.addEventListener('click', ({ currentTarget }) => {
    const next = NAMES[(NAMES.indexOf(document.documentElement.dataset.theme!) + 1) % NAMES.length]!;
    show(next);
    say((currentTarget as HTMLElement).querySelector(`.theme-${next}`)?.textContent ?? '');
    try {
      localStorage.setItem(KEY, next);
    } catch {}
  });
  // Chosen in another tab, or on another page before Back brought this one again.
  addEventListener('storage', read);
  addEventListener('pageshow', ({ persisted }) => persisted && read());
}
