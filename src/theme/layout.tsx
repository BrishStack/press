import { type Renderable, Show } from '@brishstack/js';
import { copy } from '@brishstack/icons/set';
import { Icon } from './icon.js';
import type { View } from './view.js';

/** The id of the text. No heading can have one with a `:`. */
const TEXT = 'page:text';

/** The whole page. The browser script finds what it needs by the classes and `data-` names here. */
export const Layout = (view: View): Renderable => {
  const { Header, Side, OnThisPage, Pager, Home, Missing } = view.parts;
  const guide = view.kind === 'guide';
  return (
    <>
      <a class="skip btn btn-primary" href={`#${TEXT}`}>
        {view.texts.skip}
      </a>
      <Header {...view} />
      <div
        class={
          guide
            ? 'mx-auto max-w-352 lg:grid lg:min-h-[calc(100dvh-3.8125rem)] lg:grid-cols-[14.75rem_minmax(0,1fr)] lg:gap-x-11 lg:pe-7 xl:grid-cols-[14.75rem_minmax(0,1fr)_13rem]'
            : 'mx-auto max-w-352'
        }
      >
        <Side {...view} />
        <main id={TEXT} tabindex="-1" class="min-w-0 px-4.5 pt-5.5 pb-8 outline-none lg:px-0 lg:pt-8 lg:pb-12">
          <Show when={guide}>
            <div class="guide" innerHTML={view.html} />
            <Pager {...view} />
          </Show>
          <Show when={view.kind === 'home'}>
            <Home {...view} />
          </Show>
          <Show when={view.kind === 'missing'}>
            <Missing {...view} />
          </Show>
        </main>
        <Show when={guide}>
          <OnThisPage {...view} />
        </Show>
      </div>
      <p class="sr-only" role="status" data-said />
      <template data-copy data-copied={view.texts.copied} data-not-copied={view.texts.notCopied}>
        <button type="button" class="copy">
          <Icon of={copy} />
          <span>{view.texts.copy}</span>
        </button>
      </template>
    </>
  );
};
