const NAMES = ['tabindex', 'role', 'aria-label'];

/** A box is a stop for the Tab key only while there is something to scroll in it. */
export function scrollers(): void {
  const saved = new Map<Element, (string | null)[]>();
  // On a wide screen it scrolls up and down, when it is longer than the window.
  const side = document.querySelector('.side details');
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const scrolls =
        target === side ? target.scrollHeight > target.clientHeight : target.scrollWidth > target.clientWidth;
      // Not while someone is in it: the focus would be lost.
      if (!scrolls && target === document.activeElement) continue;
      for (const [at, name] of NAMES.entries())
        if (scrolls) target.setAttribute(name, saved.get(target)![at]!);
        else target.removeAttribute(name);
    }
  });
  const watch = (box: Element, values: (string | null)[]) => {
    saved.set(box, values);
    observer.observe(box);
  };
  for (const box of document.querySelectorAll('.guide pre, .guide .table-box'))
    watch(
      box,
      NAMES.map((name) => box.getAttribute(name)),
    );
  if (side) watch(side, ['0', 'group', side.parentElement!.ariaLabel]);
}
