/** Marks where the reader is in "on this page": the last heading above the upper part of the window. */
export function headings(): void {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.contents-list a')];
  if (!links.length) return;
  const places = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  let current: HTMLAnchorElement | undefined;
  let waiting = false;
  const mark = () => {
    waiting = false;
    const root = document.documentElement;
    // The last ones may be too near the end to ever reach the top.
    const atEnd = scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 2;
    // Below a header that stays, a heading comes to stand lower.
    const below = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) + 8;
    const line = atEnd ? innerHeight : Math.max(120, below || 0);
    const at = places.filter((place) => place!.getBoundingClientRect().top <= line).length - 1;
    const next = links[Math.max(at, 0)];
    if (next === current) return;
    current?.removeAttribute('aria-current');
    next?.setAttribute('aria-current', 'true');
    current = next;
  };
  const soon = () => {
    if (!waiting) requestAnimationFrame(mark);
    waiting = true;
  };
  addEventListener('scroll', soon, { passive: true });
  addEventListener('resize', soon);
  mark();
}
