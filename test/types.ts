import { type Config, defineConfig } from '@brishstack/press';

defineConfig({});
const config: Config = defineConfig({
  title: 'Tea',
  base: '/tea',
  sources: [{ from: 'guide', at: '/', edit: 'https://github.com/a/b/edit/main/guide/:path' }],
  side: { '/': [{ text: 'Start', pages: ['first'] }] },
  languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
  moved: { '/old': '/new' },
});
// @ts-expect-error a list, not a folder
defineConfig({ sources: 'docs' });
// @ts-expect-error no such setting
defineConfig({ sourcs: [] });
// @ts-expect-error `at` is missing
defineConfig({ sources: [{ from: 'docs' }] });
void config;
