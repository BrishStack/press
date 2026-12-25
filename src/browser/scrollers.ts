const NAMES = ['tabindex', 'role', 'aria-label'];

/** A box is a stop for the Tab key only while there is something to scroll in it. */
export function scrollers(): void {
  const saved = new Map<Element, (string | null)[]>();
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const scrolls = target.scrollWidth > target.clientWidth;
      // Not while someone is in it: the focus would be lost.
      if (!scrolls && target === document.activeElement) continue;
      for (const [at, name] of NAMES.entries())
        if (scrolls) target.setAttribute(name, saved.get(target)![at]!);
        else target.removeAttribute(name);
    }
  });
  for (const box of document.querySelectorAll('.guide pre, .guide .table-box')) {
    saved.set(
      box,
      NAMES.map((name) => box.getAttribute(name)),
    );
    observer.observe(box);
  }
}
