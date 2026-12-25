import { For, type Renderable, Show } from '@brishstack/js';
import type { View } from './view.js';

/** The first page of a site: the guide of that page, or a list of what there is. */
export const Home = (view: View): Renderable => (
  <Show when={!view.html} fallback={<div class="guide home" innerHTML={view.html} />}>
    <div class="guide home">
      <h1>{view.title}</h1>
      <p class="action">
        <a href={view.groups[0]?.links[0]?.href}>{view.texts.start}</a>
      </p>
      <For each={view.groups}>
        {(group) => (
          <>
            <Show when={group.text}>
              <h2>{group.text}</h2>
            </Show>
            <ul>
              <For each={group.links}>
                {(link) => (
                  <li>
                    <a href={link.href}>{link.text}</a>
                    <Show when={link.note}>
                      <code>{link.note}</code>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </>
        )}
      </For>
    </div>
  </Show>
);

/** What a server shows for an address that is not there. */
export const Missing = (view: View): Renderable => (
  <div class="guide home">
    <h1>{view.texts.missing}</h1>
    <p>{view.texts.missingText}</p>
    <p class="action">
      <a href={view.home}>{view.texts.toHome}</a>
    </p>
  </div>
);
