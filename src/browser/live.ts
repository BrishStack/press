// The script of a page with live examples, in place of the one of every page.
import './index.js';
import type { draw } from './example.js';

interface Script {
  start: (box: Element, failed: Parameters<typeof draw>[2]) => void;
}

/** What stands in the box of an example that does not work. */
function failed(box: HTMLElement, error: unknown): Element {
  console.error(error);
  const line = document.createElement('p');
  line.className = 'failed';
  line.setAttribute('role', 'alert');
  line.textContent = `${box.dataset.failed} ${error}`;
  return line;
}

async function start(box: HTMLElement): Promise<void> {
  const { live, frame } = box.dataset;
  if (frame !== undefined) {
    const inner = document.createElement('iframe');
    inner.title = box.getAttribute('aria-label')!;
    inner.src = live!;
    box.append(inner);
    return;
  }
  try {
    const script: Script = await import(/* @vite-ignore */ live!);
    script.start(box, (error) => failed(box, error));
  } catch (error) {
    box.replaceChildren(failed(box, error));
  }
}

const near = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      void start(target as HTMLElement);
    }
  },
  { rootMargin: '300px' },
);
for (const box of document.querySelectorAll('[data-live]')) near.observe(box);

// In a frame, the theme is that of the page around it, also when the choice cannot be saved.
const outer = window.frameElement?.ownerDocument.documentElement;
if (outer) {
  const follow = () => {
    const { classList, dataset } = document.documentElement;
    classList.remove('light', 'dark', 'device');
    classList.add(outer.dataset.theme!);
    dataset.theme = outer.dataset.theme;
  };
  follow();
  new MutationObserver(follow).observe(outer, { attributeFilter: ['data-theme'] });
}
