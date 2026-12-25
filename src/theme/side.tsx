import { For, type Renderable, Show } from '@brishstack/js';
import { chevronDown } from '@brishstack/icons/set';
import { NavLinks } from './header.js';
import { Icon } from './icon.js';
import type { View } from './view.js';

/** Where the page stands: the name of its group, and its own. */
function place({ kind, groups, title, texts }: View): string {
  const group = groups.find(({ links }) => links.some(({ current }) => current));
  if (kind !== 'guide' || !group) return texts.menu;
  return group.text ? `${group.text}, ${title}` : title;
}

/**
 * The list of pages. On a wide screen it stands beside the text; on a narrow one it is a menu below the header, which
 * opens without a script and also has the links of the header.
 */
export const Side = (view: View): Renderable => (
  <Show when={view.groups.length > 0 || view.nav.length > 0}>
    <nav
      class={`side border-b border-line print:hidden lg:border-e lg:border-b-0 ${view.kind === 'guide' ? '' : 'lg:hidden'}`}
      aria-label={view.texts.pages}
    >
      <details class="menu lg:sticky lg:top-0 lg:max-h-dvh lg:overflow-y-auto">
        <summary class="flex min-h-11 items-center justify-between gap-3 px-4.5 py-2 text-[.9375rem] text-quiet">
          <span>
            <span class="sr-only">{place(view) === view.texts.menu ? '' : `${view.texts.menu}: `}</span>
            {place(view)}
          </span>
          <Icon of={chevronDown} />
        </summary>
        <div class="flex flex-col gap-5.5 px-4.5 pb-6 text-[.9375rem] lg:py-6.5 lg:ps-7">
          <Show when={view.nav.length > 0}>
            <NavLinks links={view.nav} class="border-b border-line pb-3 lg:hidden [&_a]:block [&_a]:px-3 [&_a]:py-1" />
          </Show>
          <For each={view.groups}>
            {(group) => (
              <div>
                <Show when={group.text}>
                  <p class="mb-1.5 px-3 font-semibold">{group.text}</p>
                </Show>
                <ul>
                  <For each={group.links}>
                    {(link) => (
                      <li>
                        <a class="row" href={link.href} aria-current={link.current}>
                          {link.text}
                        </a>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            )}
          </For>
        </div>
      </details>
    </nav>
  </Show>
);
