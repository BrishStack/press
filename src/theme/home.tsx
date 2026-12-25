import { For, type Renderable, Show } from '@brishstack/js';
import { Name } from './name.js';
import { writingOf } from './texts.js';
import type { View } from './view.js';

/** What the guide itself says, in its own language. */
export const Guide = (view: View): Renderable => {
  const { direction, isLatin } = writingOf(view.textLanguage);
  const isOther = view.textLanguage !== view.language;
  return (
    <div
      class={view.kind === 'home' ? 'guide home' : 'guide'}
      lang={isOther ? view.textLanguage : undefined}
      dir={isOther ? direction : undefined}
      data-spaced={isOther && !isLatin ? '' : undefined}
      innerHTML={view.html}
    />
  );
};

/** The first page of a site: the guide of that page, or a list of what there is. */
export const Home = (view: View): Renderable => (
  <Show when={!view.html} fallback={<Guide {...view} />}>
    <div class="guide home">
      <h1>{view.title}</h1>
      <p class="action">
        <a href={view.groups[0]?.links[0]?.href}>{view.texts.start}</a>
      </p>
      <For each={view.groups}>
        {(group) => (
          <>
            <Show when={group.text}>
              <h2>
                <Name text={group.text!} language={group.language} />
              </h2>
            </Show>
            <ul>
              <For each={group.links}>
                {(link) => (
                  <li>
                    <a href={link.href}>
                      <Name {...link} />
                    </a>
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

/** What a server shows for an address that is not there, whatever its language: so it says so in each of them. */
export const Missing = (view: View): Renderable => (
  <div class="guide home">
    <h1>{view.texts.missing}</h1>
    <p>{view.texts.missingText}</p>
    <p class="action">
      <a href={view.home}>{view.texts.toHome}</a>
    </p>
    <For each={view.languages.filter(({ texts }) => texts.missing !== view.texts.missing)}>
      {({ code, texts, href }) => (
        <div lang={code} dir={writingOf(code).direction}>
          <h2>{texts.missing}</h2>
          <p>{texts.missingText}</p>
          <p>
            <a href={href}>{texts.toHome}</a>
          </p>
        </div>
      )}
    </For>
  </div>
);
