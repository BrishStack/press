import { For, type Renderable, Show } from '@brishstack/js';
import { Name } from './name.js';
import type { PageLink, View } from './view.js';

/** The headings of the page, and where to change it. */
export const OnThisPage = (view: View): Renderable => {
  const headings = view.headings.filter(({ level }) => level === 2 || level === 3);
  return (
    <Show when={headings.length > 0 || view.edit || view.markdown}>
      <aside class="text-sm lg:col-start-2 xl:col-start-3 print:hidden">
        <div class="px-4.5 pb-10 lg:px-0 xl:sticky xl:top-(--press-top) xl:max-h-[calc(100dvh-var(--press-top))] xl:overflow-y-auto xl:py-8.5 xl:pe-1">
          <Show when={headings.length > 0}>
            <nav class="contents-list hidden xl:block" aria-label={view.texts.onThisPage}>
              <p class="mb-1.5 font-semibold">{view.texts.onThisPage}</p>
              <ul>
                <For each={headings}>
                  {(heading) => (
                    <li class={heading.level === 3 ? 'ps-3' : undefined}>
                      <a class="nav block py-1" href={`#${encodeURIComponent(heading.id)}`}>
                        <Name
                          text={heading.text}
                          language={view.textLanguage === view.language ? undefined : view.textLanguage}
                        />
                      </a>
                    </li>
                  )}
                </For>
              </ul>
              <hr class="my-4 border-line" />
            </nav>
          </Show>
          <Show when={view.edit}>
            <a class="nav inline-block py-1" href={view.edit}>
              {view.texts.edit}
            </a>
          </Show>
          <Show when={view.markdown}>
            <div>
              <button type="button" class="nav needs-script py-1" data-copy-page={view.markdown}>
                {view.texts.copyPage}
              </button>
            </div>
          </Show>
        </div>
      </aside>
    </Show>
  );
};

const Neighbour = (props: { link: PageLink | undefined; label: string; rel: 'prev' | 'next' }): Renderable => (
  <Show when={props.link}>
    {(link) => (
      <a class={`neighbour ${props.rel === 'next' ? 'ms-auto text-end' : ''}`} rel={props.rel} href={link().href}>
        <span class="block text-sm text-quiet">{props.label}</span>
        <span class="font-semibold">
          <Name {...link()} />
        </span>
      </a>
    )}
  </Show>
);

/** The pages before and after this one in the side list. */
export const Pager = (view: View): Renderable => (
  <Show when={view.before || view.next}>
    <nav class="mt-9 flex gap-6 border-t border-line pt-4 print:hidden" aria-label={view.texts.around}>
      <Neighbour link={view.before} label={view.texts.before} rel="prev" />
      <Neighbour link={view.next} label={view.texts.next} rel="next" />
    </nav>
  </Show>
);
