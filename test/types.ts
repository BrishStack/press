import { type Config, defineConfig } from '@brishstack/press';
import { Header, type Part, type Parts, type View } from '@brishstack/press/theme';

defineConfig({});
const config: Config = defineConfig({
  title: 'Tea',
  base: '/tea',
  sources: [{ from: 'guide', at: '/', edit: 'https://github.com/a/b/edit/main/guide/:path' }],
  side: { '/': [{ text: 'Start', pages: ['first'] }] },
  languages: {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn', texts: { next: 'পরে', checked: ':packages', example: 'উদাহরণ' } },
  },
  moved: { '/old': '/new' },
  nav: [{ text: { en: 'Guide', bn: 'গাইড' }, to: '/guide' }],
  theme: './theme.css',
  parts: { Header: (view) => [Header(view), view.texts.next] },
});
// @ts-expect-error a list, not a folder
defineConfig({ sources: 'docs' });
// @ts-expect-error no such setting
defineConfig({ sourcs: [] });
// @ts-expect-error `at` is missing
defineConfig({ sources: [{ from: 'docs' }] });
// @ts-expect-error no such part
defineConfig({ parts: { Heder: () => '' } });
// @ts-expect-error no such text
defineConfig({ languages: { en: { name: 'English', texts: { nxt: 'Next' } } } });
const part: Part = (view: View) => view.title;
const some: Partial<Parts> = { Pager: part };
void some;
void config;
