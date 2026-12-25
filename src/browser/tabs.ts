/** Rows of tabs over blocks of code, with the keys of the ARIA pattern: arrows, Home and End. */
export function tabs(): void {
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
    for (const [at, tab] of all.entries()) {
      tab.addEventListener('click', () => choose(at));
      tab.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const forward = getComputedStyle(list).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
        const to = { [forward]: at + 1, [back]: at - 1, Home: 0, End: -1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = (to + all.length) % all.length;
        choose(next);
        all[next]!.focus();
      });
    }
  }
}
