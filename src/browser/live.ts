// The script of a page with live examples, in place of the one of every page.
import './index.js';
import type { draw } from './example.js';

interface Script {
  start: (box: Element, failed: Parameters<typeof draw>[2]) => (() => void) | undefined;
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

const disposers = new Set<() => void>();
let near: IntersectionObserver | undefined;

async function start(box: HTMLElement, generation: number): Promise<void> {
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
    if (generation !== currentGeneration || !box.isConnected) return;
    const dispose = script.start(box, (error) => failed(box, error));
    if (typeof dispose === 'function') disposers.add(dispose);
  } catch (error) {
    if (generation !== currentGeneration || !box.isConnected) return;
    box.replaceChildren(failed(box, error));
  }
}

let currentGeneration = 0;

/** Disposes all currently mounted live examples and stops observing pending boxes. */
export function disposeLive(): void {
  currentGeneration++;
  near?.disconnect();
  near = undefined;
  for (const dispose of disposers) {
    try {
      dispose();
    } catch (error) {
      console.error(error);
    }
  }
  disposers.clear();
}

/** Observes all `[data-live]` boxes in the document and mounts them as they approach the viewport. */
export function mountLive(): void {
  const generation = currentGeneration;
  near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        near?.unobserve(target);
        void start(target as HTMLElement, generation);
      }
    },
    { rootMargin: '300px' },
  );
  for (const box of document.querySelectorAll('[data-live]')) near.observe(box);
}

mountLive();
type NavHook = { dispose?: () => void; mount?: () => void };
((globalThis as typeof globalThis & { __pressNav?: NavHook[] }).__pressNav ??= []).push({
  dispose: disposeLive,
  mount: mountLive,
});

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
