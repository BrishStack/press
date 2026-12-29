// The script of a page with live examples, in place of the one of every page.
import './index.js';
import type { drawChoice } from './device.js';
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

/** How wide the page in a frame is, in pixels, so that its classes for widths count as on the device. */
const WIDTHS = [390, 768, 1024];

/** A page of its own in the width of a device, made smaller when there is less room, and the choice of the device. */
async function startFrame(box: HTMLElement, generation: number): Promise<void> {
  const { live, frame, device } = box.dataset;
  const [name = '', ...names] = frame!.split('|');
  const inner = document.createElement('iframe');
  inner.title = box.getAttribute('aria-label')!;
  inner.src = live!;
  const view = document.createElement('div');
  view.className = 'screen';
  view.append(inner);
  const label = document.createElement('span');
  // The button of the choice has the same name.
  label.ariaHidden = 'true';
  label.textContent = name;
  const place = document.createElement('div');
  const line = document.createElement('div');
  line.className = 'device';
  line.append(label, place);
  box.append(line, view);

  let chosen = 0;
  let show = (_value: string) => {};
  const resize = () => {
    const { clientWidth, clientHeight } = view;
    if (!clientWidth) return;
    // Until the reader chooses: the widest device that is still easy to read here.
    const width = chosen || ([...WIDTHS].reverse().find((each) => clientWidth / each > 0.85) ?? WIDTHS[0]!);
    const scale = Math.min(1, clientWidth / width);
    inner.style.width = `${width}px`;
    inner.style.height = `${clientHeight / scale}px`;
    inner.style.transform = `translateX(-50%) scale(${scale})`;
    show(`${width}`);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(view);
  disposers.add(() => observer.disconnect());
  try {
    const script: { drawChoice: typeof drawChoice } = await import(/* @vite-ignore */ device!);
    if (generation !== currentGeneration || !box.isConnected) return;
    const options = names.map((each, at) => ({ value: `${WIDTHS[at]}`, text: `${each}, ${WIDTHS[at]} px` }));
    const choice = script.drawChoice(place, name, options, (value) => {
      chosen = Number(value);
      resize();
    });
    disposers.add(choice.stop);
    show = choice.show;
    resize();
  } catch (error) {
    // The example works without the choice.
    console.error(error);
    line.remove();
  }
}

const disposers = new Set<() => void>();
let near: IntersectionObserver | undefined;

async function start(box: HTMLElement, generation: number): Promise<void> {
  const { live, frame } = box.dataset;
  if (frame !== undefined) return startFrame(box, generation);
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
