import { type Config, defineConfig } from '@brishstack/press';
import { Header, type Part, type Parts, type View } from '@brishstack/press/theme';

defineConfig({});
const config: Config = defineConfig({
  title: 'Tea',
  site: 'https://tea.example',
  base: '/tea',
  sources: [{ from: 'guide', at: '/', edit: 'https://github.com/a/b/edit/main/guide/:path', without: ['inside'] }],
  side: { '/': [{ text: 'Start', pages: ['first'] }] },
  languages: {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn', texts: { next: 'পরে', checked: ':packages', example: 'উদাহরণ' } },
  },
  moved: { '/old': '/new' },
  nav: [{ text: { en: 'Guide', bn: 'গাইড' }, to: '/guide' }],
  theme: './theme.css',
  picture: { from: './share.png', text: { en: 'A cup', bn: 'কাপ' } },
  parts: { Header: (view) => [Header(view), view.texts.next] },
});
// @ts-expect-error a list, not a folder
defineConfig({ sources: 'docs' });
// @ts-expect-error no such setting
defineConfig({ sourcs: [] });
// @ts-expect-error `at` is missing
defineConfig({ sources: [{ from: 'docs' }] });
// @ts-expect-error a list, not a name
defineConfig({ sources: [{ from: 'docs', at: '/', without: 'inside' }] });
// @ts-expect-error what the picture shows is missing
defineConfig({ picture: { from: './share.png' } });
// @ts-expect-error no such part
defineConfig({ parts: { Heder: () => '' } });
// @ts-expect-error no such text
defineConfig({ languages: { en: { name: 'English', texts: { nxt: 'Next' } } } });
const part: Part = (view: View) => view.title;
const some: Partial<Parts> = { Pager: part };
void some;
void config;
