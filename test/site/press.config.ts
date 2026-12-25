import type { Config } from '../../src/index.js';

export default {
  title: 'Tea',
  base: '/tea-shop',
  sources: [
    { from: 'guide', at: '/' },
    { from: 'tea/docs', at: '/tea', edit: 'https://github.com/me/tea/edit/main/docs/:path' },
  ],
  side: { '/start': [{ text: 'First', pages: ['water', 'cups'] }] },
  languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
  moved: { '/cups': '/start/cups#small-cups', '/shop': 'https://shop.example/' },
} satisfies Config;
