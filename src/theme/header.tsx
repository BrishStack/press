import { Show, For, type Renderable } from '@brishstack/js';
import { appearance, chevronDown, moon, search, sun } from '@brishstack/icons/set';
import { Icon } from './icon.js';
import type { PageLink, View } from './view.js';

const control = 'btn btn-outline min-h-(--ui-control) border-edge bg-surface';

/** The links from the settings. They stand at the top, and in the menu where there is no room for them. */
export const NavLinks = (props: { links: PageLink[]; class: string }): Renderable => (
  <ul class={props.class}>
    <For each={props.links}>
      {(link) => (
        <li>
          <a class="nav" href={link.href} aria-current={link.current}>
            {link.text}
          </a>
        </li>
      )}
    </For>
  </ul>
);

/** This page in the other languages. */
export const Languages = (view: View): Renderable => (
  <Show when={view.languages.length > 0}>
    <details class="menu relative">
      <summary class={`${control} px-3`}>
        <span class="sr-only">{`${view.texts.language}: ${view.languages.find((each) => each.current)?.text}`}</span>
        <span class="uppercase">{view.language}</span>
        <Icon of={chevronDown} />
      </summary>
      <ul class="absolute end-0 top-full z-20 mt-1.5 min-w-44 rounded-panel rounded-se-[min(var(--radius-panel),calc(var(--radius-corner)_+_max(0px,var(--radius-corner)_-_var(--radius-control)_+_0.01px)*9999))] border border-line bg-surface p-1.5 shadow-lg">
        <For each={view.languages}>
          {(each) => (
            <li>
              <a
                class="row"
                href={each.href}
                hreflang={each.code}
                lang={each.code}
                aria-current={each.current}
                data-same={each.sameSections ? '' : undefined}
              >
                {each.text}
              </a>
            </li>
          )}
        </For>
      </ul>
    </details>
  </Show>
);

/** Opens the box for searching, which stands in `Layout`. On a narrow screen it is only its sign. */
export const SearchButton = (view: View): Renderable => (
  <button
    type="button"
    class={`${control} needs-script size-(--ui-control) px-0 text-quiet lg:w-57.5 lg:justify-start lg:px-3`}
    aria-haspopup="dialog"
    aria-keyshortcuts="/ Control+K Meta+K"
    data-search-button
  >
    <Icon of={search} />
    <span class="sr-only lg:not-sr-only">{view.texts.search}</span>
    <span class="ms-auto hidden rounded-[5px] border border-line px-1.5 font-mono text-xs lg:block" aria-hidden="true">
      /
    </span>
  </button>
);

/** Light, dark, or as the device. The stylesheet shows the one of the three signs that is chosen. */
export const ThemeButton = (view: View): Renderable => (
  <button type="button" class={`${control} needs-script size-(--ui-control) px-0`} data-theme-button>
    <For
      each={
        [
          ['light', sun],
          ['dark', moon],
          ['device', appearance],
        ] as const
      }
    >
      {([name, sign]) => (
        <span class={`theme-${name}`}>
          <Icon of={sign} />
          <span class="sr-only">{view.texts[name]}</span>
        </span>
      )}
    </For>
  </button>
);

/** Only Latin letters may move closer: others join. The title can be in another language than the page. */
const isLatin = (text: string) => /^[\p{Script=Latin}\P{L}]*$/u.test(text);

/** The line at the top: the name of the site, its links, the languages and the theme. */
export const Header = (view: View): Renderable => (
  <header class="border-b border-line print:hidden">
    <Show when={view.notice}>
      <p class="press-notice">{view.notice}</p>
    </Show>
    <div class="mx-auto flex min-h-15 max-w-352 flex-wrap items-center gap-x-6.5 gap-y-2 px-4.5 py-2.5 lg:px-7">
      <a
        class={`nav text-ink text-[1.0625rem] font-bold ${isLatin(view.site ?? view.texts.home) ? 'tracking-tight' : ''}`}
        href={view.home}
      >
        {view.site ?? view.texts.home}
      </a>
      <Show when={view.nav.length > 0}>
        <nav class="hidden lg:block" aria-label={view.texts.main}>
          <NavLinks links={view.nav} class="flex flex-wrap gap-x-5.5 text-[.9375rem]" />
        </nav>
      </Show>
      <div class="ms-auto flex flex-wrap items-center justify-end gap-2.5">
        <view.parts.SearchButton {...view} />
        <view.parts.Languages {...view} />
        <view.parts.ThemeButton {...view} />
      </div>
    </div>
  </header>
);
