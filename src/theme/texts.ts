/** The texts of the theme itself. English, and what each one is for. */
export const english = {
  /** The first thing the Tab key reaches. */
  skip: 'Skip to the text',
  menu: 'Menu',
  /** The name of the links at the top. */
  main: 'Main',
  /** The name of the list of pages. */
  pages: 'Pages',
  /** The field above a long list of pages, and what stands there when none has what was typed. */
  find: 'Find a page',
  findNone: 'No page has this name.',
  onThisPage: 'On this page',
  before: 'Before',
  next: 'Next',
  /** The name of the two links to the pages around this one. */
  around: 'Before and next',
  /** Stands before the day a guide was last changed. */
  updated: 'Last updated',
  edit: 'Edit this page',
  /** Copies the guide as Markdown. */
  copyPage: 'Copy page',
  language: 'Language',
  /** What the button for light and dark says, one for each choice. */
  light: 'Theme: light',
  dark: 'Theme: dark',
  device: 'Theme: as the device',
  /** The button that opens the search, and the box itself. */
  search: 'Search',
  searchLoading: 'Loading …',
  searchFailed: 'The search could not be loaded. If trying again does not help, load the page again.',
  searchAgain: 'Try again',
  /** How many sections were found: `:count` in all, of which `:shown` are shown. */
  results: 'Results: :count',
  bestResults: 'Results: :count. The best :shown are shown.',
  /** Above the results when none of them has all that was typed. */
  someResults: 'No section has all of these words. These have some of them.',
  noResults: 'No guide has all of these words. Try fewer words, or only the start of one.',
  /** The keys in the box. */
  searchMove: '↑ ↓ to move',
  searchOpen: 'Enter to open',
  searchClose: 'Esc to close',
  /** The choice there, for those who press single keys by accident. */
  oneKey: 'Use the keys / and F',
  /** The button for those who have no such keys. */
  close: 'Close',
  /** Stands above a guide that is shown in the first language of the site. */
  untranslated: 'This guide is not translated yet. You see the original.',
  copy: 'Copy',
  copied: 'Copied',
  notCopied: 'It could not be copied. It is selected now.',
  /** The names of a box with code or a table, for screen readers. */
  code: 'Code',
  table: 'Table',
  /** The name of a row of tabs. */
  tabs: 'Choose one',
  /** The name of the place where an example runs, before its number. */
  example: 'Example',
  /** Stands before what went wrong in it. */
  failed: 'This example does not work.',
  screen: 'Device',
  phone: 'Phone',
  tablet: 'Tablet',
  laptop: 'Laptop',
  /** Under an example that `bspress build --check` looked at. `:packages` is such as `ui 0.1.0`. */
  checked: 'Checked with :packages',
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
  footnotes: 'Footnotes',
  /** Leads from a footnote to its place in the text. */
  back: 'Back to the text',
  /** The first page of a site without a name, and the link to it. */
  home: 'Home',
  start: 'Start reading',
  missing: 'Page not found',
  missingText: 'There is no page at this address.',
  toHome: 'To the first page',
  moved: 'This page has moved',
};
export type Texts = typeof english;

/** What is missing here is in English. */
const bangla: Partial<Texts> = {
  skip: 'মূল লেখায় যান',
  menu: 'মেনু',
  main: 'প্রধান',
  pages: 'সব পাতা',
  onThisPage: 'এই পাতায়',
  before: 'আগের পাতা',
  next: 'পরের পাতা',
  around: 'আগের ও পরের পাতা',
  updated: 'সর্বশেষ পরিবর্তন',
  edit: 'এই পাতা সম্পাদনা করুন',
  copyPage: 'পাতাটি কপি করুন',
  language: 'ভাষা',
  light: 'থিম: হালকা',
  dark: 'থিম: গাঢ়',
  device: 'থিম: ডিভাইসের মতো',
  search: 'খুঁজুন',
  searchLoading: 'লোড হচ্ছে …',
  searchFailed: 'খোঁজার ব্যবস্থাটি লোড করা যায়নি। আবার চেষ্টা করেও না হলে পাতাটি আবার লোড করুন।',
  searchAgain: 'আবার চেষ্টা করুন',
  results: 'ফলাফল: :count',
  bestResults: 'ফলাফল: :count। সেরা :shownটি দেখানো হচ্ছে।',
  someResults: 'সব শব্দ একসঙ্গে কোথাও নেই। এগুলোতে কিছু শব্দ আছে।',
  noResults: 'সব শব্দ একসঙ্গে কোনো গাইডে নেই। কম শব্দ লিখুন, বা শব্দের শুধু শুরুটা।',
  searchMove: '↑ ↓ চেপে সরুন',
  searchOpen: 'Enter চেপে খুলুন',
  searchClose: 'Esc চেপে বন্ধ করুন',
  close: 'বন্ধ করুন',
  untranslated: 'এই গাইডটি এখনো অনুবাদ করা হয়নি। মূল লেখাটি দেখানো হচ্ছে।',
  copy: 'কপি',
  copied: 'কপি হয়েছে',
  notCopied: 'কপি করা যায়নি। লেখাটি এখন নির্বাচিত।',
  code: 'কোড',
  table: 'ছক',
  tabs: 'একটি বেছে নিন',
  example: 'উদাহরণ',
  failed: 'এই উদাহরণটি কাজ করছে না।',
  screen: 'ডিভাইস',
  phone: 'ফোন',
  tablet: 'ট্যাবলেট',
  laptop: 'ল্যাপটপ',
  checked: ':packages দিয়ে যাচাই করা',
  note: 'মনে রাখুন',
  tip: 'পরামর্শ',
  important: 'গুরুত্বপূর্ণ',
  warning: 'সতর্কতা',
  caution: 'সাবধান',
  footnotes: 'পাদটীকা',
  back: 'লেখায় ফিরে যান',
  home: 'প্রথম পাতা',
  start: 'পড়া শুরু করুন',
  missing: 'পাতাটি পাওয়া যায়নি',
  missingText: 'এই ঠিকানায় কোনো পাতা নেই।',
  toHome: 'প্রথম পাতায় যান',
  moved: 'এই পাতার ঠিকানা বদলেছে',
};

const RIGHT_TO_LEFT = ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr'];

/** How a language is written. Only Latin letters may move closer: others join. */
export function writingOf(language: string): { direction: 'rtl' | 'ltr'; isLatin: boolean } {
  const { script = '' } = new Intl.Locale(language).maximize();
  return { direction: RIGHT_TO_LEFT.includes(script) ? 'rtl' : 'ltr', isLatin: script === 'Latn' };
}

const known: Record<string, Partial<Texts>> = { en: english, bn: bangla };

/** The texts for a language, with those of the settings in place of ours. What nobody gave is in English. */
export function textsFor(code: string, own: Partial<Texts> = {}): Texts {
  return { ...english, ...known[new Intl.Locale(code).language], ...own };
}
