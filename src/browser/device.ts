// Goes beside the scripts of the examples when one of them is in a frame, and shares its packages with them.
import { createComponent, signal } from '@brishstack/js';
import { Select } from '@brishstack/ui/select';
import { drawIn } from './example.js';

/** The choice of a device. `show` changes it from outside, and does not tell `choose`. */
export function drawChoice(
  place: Element,
  name: string,
  options: { value: string; text: string }[],
  choose: (value: string) => void,
): { show: (value: string) => void; stop: () => void } {
  const [value, setValue] = signal(options[0]!.value);
  const stop = drawIn(
    () =>
      createComponent(Select.Root, {
        get value() {
          return value();
        },
        onValueChange(next: string) {
          setValue(next);
          choose(next);
        },
        get children() {
          return [
            createComponent(Select.Trigger, { 'aria-label': name, class: 'w-44' }),
            createComponent(Select.Content, {
              get children() {
                return options.map(({ value, text }) => createComponent(Select.Item, { value, children: text }));
              },
            }),
          ];
        },
      }),
    place,
    'device',
  );
  return { show: setValue, stop };
}
