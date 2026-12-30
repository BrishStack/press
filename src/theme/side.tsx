import { For, type Renderable, Show } from '@brishstack/js';
import { chevronDown, search } from '@brishstack/icons/set';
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

/** With more pages than this, the list is longer than two windows: it gets a field to find one, and counts. */
const LONG = 40;

/**
 * The list of pages. On a wide screen it stands beside the text; on a narrow one it is a menu below the header, which
 * opens without a script and also has the links of the header.
 */
export const Side = (view: View): Renderable => {
  const isLong = view.groups.reduce((sum, { links }) => sum + links.length, 0) > LONG;
  return (
    <Show when={view.groups.length > 0 || view.nav.length > 0}>
      <nav
        class={`side print:hidden border-line lg:border-e ${view.kind === 'guide' ? '' : 'lg:hidden'}`}
        aria-label={view.texts.pages}
      >
        <details class="menu lg:sticky lg:top-(--press-top) lg:max-h-[calc(100dvh-var(--press-top))] lg:overflow-y-auto">
          <summary class="flex min-h-11 items-center justify-between gap-3 px-4.5 py-2 text-[.9375rem] text-quiet">
            <Place {...view} />
            <Icon of={chevronDown} />
          </summary>
          <div
            class={`flex flex-col gap-5.5 px-4.5 pb-6 lg:pb-16 text-[.9375rem] ${isLong ? '' : 'lg:pt-6.5'} lg:pe-2`}
          >
            <Show when={view.nav.length > 0}>
              <NavLinks
                links={view.nav}
                class="border-b border-line pb-3 lg:hidden [&_a]:block [&_a]:px-3 [&_a]:py-1"
              />
            </Show>
            <Show when={isLong}>
              <div class="find needs-script">
                <Icon of={search} />
                <input
                  type="search"
                  aria-label={view.texts.find}
                  placeholder={view.texts.find}
                  aria-keyshortcuts="F"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  enterkeyhint="go"
                />
                <span class="key" aria-hidden="true">
                  F
                </span>
              </div>
              <p class="none px-3 text-quiet" hidden>
                {view.texts.findNone}
              </p>
            </Show>
            <For each={view.groups}>
              {(group) => (
                <div class="group">
                  <Show when={group.text}>
                    {(text) => (
                      <p class="mb-1.5 flex justify-between gap-3 px-3 font-semibold">
                        <Name text={text()} language={group.language} />
                        <Show when={isLong}>
                          <span class="count">{group.links.length.toLocaleString(view.language)}</span>
                        </Show>
                      </p>
                    )}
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
};
