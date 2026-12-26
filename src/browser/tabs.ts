const KEY = 'press-tabs';

/**
 * Rows of tabs over blocks of code, with the keys of the ARIA pattern: arrows, Home and End. A name that the reader
 * chooses, such as `pnpm`, counts for every row that has it, also on other pages.
 */
export function tabs(): void {
  /** The names that were chosen, the last one first. */
  let names: string[] = [];
  try {
    names = (localStorage.getItem(KEY) ?? '').split('\n');
  } catch {
    // Storage is off: a choice holds for this page.
  }
  const rows: (() => void)[] = [];
  for (const list of document.querySelectorAll('.code-tabs > [role="tablist"]')) {
    const all = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panels = all.map((tab) => document.getElementById(tab.getAttribute('aria-controls')!)!);
    for (const [at, panel] of panels.entries()) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', all[at]!.id);
    }
    const choose = (chosen: number) => {
      for (const [at, tab] of all.entries()) {
        tab.setAttribute('aria-selected', String(at === chosen));
        tab.tabIndex = at === chosen ? 0 : -1;
        panels[at]!.toggleAttribute('data-shown', at === chosen);
      }
    };
    const follow = () => {
      const name = names.find((each) => all.some((tab) => tab.textContent === each));
      if (name) choose(all.findIndex((tab) => tab.textContent === name));
    };
    follow();
    rows.push(follow);
    const pick = (at: number) => {
      const name = all[at]!.textContent!;
      names = [name, ...names.filter((each) => each !== name)].slice(0, 9);
      const { top } = list.getBoundingClientRect();
      for (const row of rows) row();
      choose(at);
      // Rows above may be higher now, or lower: this one stays where the reader looks.
      scrollBy({ top: list.getBoundingClientRect().top - top, behavior: 'instant' });
      try {
        localStorage.setItem(KEY, names.join('\n'));
      } catch {}
    };
    for (const [at, tab] of all.entries()) {
      tab.addEventListener('click', () => pick(at));
      tab.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const forward = getComputedStyle(list).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
        const to = { [forward]: at + 1, [back]: at - 1, Home: 0, End: -1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = (to + all.length) % all.length;
        pick(next);
        all[next]!.focus();
      });
    }
  }
}
