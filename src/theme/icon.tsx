import type { Renderable } from '@brishstack/js';
import { type IconData, renderIcon } from '@brishstack/icons';

/** A sign beside a text. Screen readers leave it out. */
export const Icon = (props: { of: IconData }): Renderable => (
  <span class="contents" innerHTML={renderIcon(props.of, { size: '1.125rem', class: 'shrink-0' })} />
);
