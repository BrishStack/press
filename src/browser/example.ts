// Goes into the script of each example, with the packages of the example itself.
import { ErrorBoundary } from '@brishstack/js/async';
import { createComponent, render } from '@brishstack/web';

/** Shows what an example exports. When it fails, now or later, `failed` makes what stands in its place. */
export function draw(example: unknown, box: Element, failed: (error: unknown) => Element): () => void {
  return render(
    () =>
      createComponent(ErrorBoundary, {
        fallback: failed,
        get children() {
          return (typeof example === 'function' ? createComponent(example as never, {}) : example) as Element;
        },
      }),
    box,
  );
}
