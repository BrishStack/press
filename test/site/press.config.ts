import type { Config } from '../../src/index.js';

export default {
  title: 'Tea',
  site: 'https://tea.example',
  base: '/tea-shop',
  sources: [
    { from: 'guide', at: '/', edit: 'https://github.com/me/tea-shop/edit/main/guide/:path' },
    { from: 'tea/docs', at: '/tea', edit: 'https://github.com/me/tea/edit/main/docs/:path' },
  ],
  nav: [
    { text: { en: 'Guide', bn: 'গাইড', ar: 'الدليل' }, to: '/start' },
    { text: { en: 'Leaves', bn: 'পাতা', ar: 'الأوراق' }, to: '/tea/leaf' },
  ],
  side: { '/start': [{ text: { en: 'First steps', bn: 'শুরু করুন' }, pages: ['water', 'cups', 'everything', 'live'] }] },
  languages: {
    en: { name: 'English' },
    bn: { name: 'বাংলা', from: 'bn' },
    ar: { name: 'العربية', from: 'ar', texts: { onThisPage: 'في هذه الصفحة' } },
  },
  picture: { from: 'tea/docs/leaf.png', text: { en: 'A green leaf', bn: 'একটি সবুজ পাতা' } },
  moved: { '/cups': '/start/cups#small-cups', '/shop': 'https://shop.example/' },
} satisfies Config;
