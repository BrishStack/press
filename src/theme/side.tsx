import { For, type Renderable, Show } from '@brishstack/js';
import { chevronDown } from '@brishstack/icons/set';
import { NavLinks } from './header.js';
import { Icon } from './icon.js';
import { Name } from './name.js';
import type { View } from './view.js';

/** Where the page stands: the name of its group, and its own. */
const Place = ({ kind, groups, texts }: View): Renderable => {
  const group = kind === 'guide' ? groups.find(({ links }) => links.some(({ current }) => current)) : undefined;
  return (
    <span>
      <span class="sr-only">{group ? `${texts.menu}: ` : ''}</span>
      <Show when={group} fallback={texts.menu}>
        {(each) => (
          <>
            <Show when={each().text}>
              {(text) => (
                <>
                  <Name text={text()} language={each().language} />
                  {', '}
                </>
              )}
            </Show>
            <Name {...each().links.find(({ current }) => current)!} />
          </>
        )}
      </Show>
    </span>
  );
};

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
      <details class="menu lg:sticky lg:top-(--press-top) lg:max-h-[calc(100dvh-var(--press-top))] lg:overflow-y-auto">
        <summary class="flex min-h-11 items-center justify-between gap-3 px-4.5 py-2 text-[.9375rem] text-quiet">
          <Place {...view} />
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
                  <p class="mb-1.5 px-3 font-semibold">
                    <Name text={group.text!} language={group.language} />
                  </p>
                </Show>
                <ul>
                  <For each={group.links}>
                    {(link) => (
                      <li>
                        <a class="row" href={link.href} aria-current={link.current}>
                          <Name {...link} />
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
