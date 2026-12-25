import { type Renderable, Show } from '@brishstack/js';

/** A name, with its language when that is not the one of the page. */
export const Name = (props: { text: string; language?: string | undefined }): Renderable => (
  <Show when={props.language} fallback={props.text}>
    {(language) => <bdi lang={language()}>{props.text}</bdi>}
  </Show>
);
