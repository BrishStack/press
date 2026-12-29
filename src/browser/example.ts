// Goes into the script of each example, with the packages of the example itself.
import { createRoot, onCleanup, type Renderable } from '@brishstack/js';
import { ErrorBoundary } from '@brishstack/js/async';
import { createComponent, render } from '@brishstack/web';

/** Draws into a box of a live example, with ids of its own: each script counts from the start, so its place is in them. */
export function drawIn(view: () => Renderable, box: Element, name: string): () => void {
  const at = [...document.querySelectorAll('[data-live]')].indexOf(box.closest('[data-live]')!);
  return render(() => {
    let stop = () => {};
    onCleanup(() => stop());
    return createRoot(
      (dispose) => {
        stop = dispose;
        return view();
      },
      { prefix: `${name}-${at}-` },
    );
  }, box);
}

/** Shows what an example exports. When it fails, now or later, `failed` makes what stands in its place. */
export function draw(example: unknown, box: Element, failed: (error: unknown) => Element): () => void {
  const view = () =>
    createComponent(ErrorBoundary, {
      fallback: failed,
      get children() {
        return (typeof example === 'function' ? createComponent(example as never, {}) : example) as Element;
      },
    });
  return drawIn(view, box, 'live');
}
