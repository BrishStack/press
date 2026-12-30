import { type Renderable, Show } from '@brishstack/js';
import { close, copy, search } from '@brishstack/icons/set';
import { Contents, Updated } from './guide.js';
import { Guide } from './home.js';
import { Icon } from './icon.js';
import { writingOf } from './texts.js';
import type { View } from './view.js';

/** The id of the text. No heading can have one with a `:`. */
const TEXT = 'page:text';

/** The box for searching. It is closed, and the browser script opens it and fills its list. */
const Search = ({ texts }: View): Renderable => (
  <dialog class="press-search" aria-label={texts.search}>
    <div class="panel">
      <div class="field">
        <Icon of={search} />
        <input
          type="text"
          role="combobox"
          aria-label={texts.search}
          aria-autocomplete="list"
          aria-controls="search:list"
          aria-expanded="false"
          placeholder={texts.search}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="go"
        />
        <form method="dialog">
          <button type="submit" aria-label={texts.close}>
            <Icon of={close} />
          </button>
        </form>
      </div>
      <div class="hits" id="search:list" role="listbox" aria-label={texts.search} hidden />
      <p
        class="said"
        role="status"
        data-results={texts.results}
        data-best={texts.bestResults}
        data-part={texts.someResults}
        data-none={texts.noResults}
      />
      <p class="said waiting">{texts.searchLoading}</p>
      <div role="alert">
        <p class="said failing">
          {texts.searchFailed}{' '}
          <button type="button" data-search-button>
            {texts.searchAgain}
          </button>
        </p>
      </div>
      <p class="keys">
        <span>{texts.searchMove}</span>
        <span>{texts.searchOpen}</span>
        <span>{texts.searchClose}</span>
        <label>
          <input type="checkbox" class="checkbox" data-one-key checked /> {texts.oneKey}
        </label>
      </p>
    </div>
  </dialog>
);

/** The whole page. The browser script finds what it needs by the classes and `data-` names here. */
export const Layout = (view: View): Renderable => {
  const { Header, Side, OnThisPage, Pager, Home, Missing, Footer } = view.parts;
  const guide = view.kind === 'guide';
  const isOther = view.textLanguage !== view.language;
  return (
    <>
      <a class="press-skip btn btn-primary" href={`#${TEXT}`}>
        {view.texts.skip}
      </a>
      <Header {...view} />
      <div
        class={
          guide
            ? 'mx-auto max-w-352 lg:grid lg:min-h-[calc(100dvh-3.8125rem)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-x-11 lg:pe-7 xl:grid-cols-[16rem_minmax(0,1fr)_13rem]'
            : 'mx-auto max-w-352'
        }
      >
        <div class="press-bar">
          <Side {...view} />
          <Show when={guide}>
            <Contents {...view} />
          </Show>
        </div>
        <main id={TEXT} tabindex="-1" class="min-w-0 px-4.5 pt-5.5 pb-8 outline-none lg:px-0 lg:pt-8 lg:pb-12">
          <Show when={isOther}>
            <div class="guide">
              <p class="note mt-0" role="note">
                {view.texts.untranslated}
              </p>
            </div>
          </Show>
          <Show when={guide}>
            <Guide {...view} />
            <Updated {...view} />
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
      <Footer {...view} />
      <p class="sr-only" role="status" data-said />
      <Search {...view} />
      <template data-copy data-copied={view.texts.copied} data-not-copied={view.texts.notCopied}>
        <button
          type="button"
          class="copy"
          lang={isOther ? view.language : undefined}
          dir={isOther ? writingOf(view.language).direction : undefined}
        >
          <Icon of={copy} />
          <span>{view.texts.copy}</span>
        </button>
      </template>
    </>
  );
};
