/** The texts of the theme itself. English, and what each one is for. */
export const english = {
  /** The first thing the Tab key reaches. */
  skip: 'Skip to the text',
  menu: 'Menu',
  /** The name of the links at the top. */
  main: 'Main',
  /** The name of the list of pages. */
  pages: 'Pages',
  onThisPage: 'On this page',
  before: 'Before',
  next: 'Next',
  /** The name of the two links to the pages around this one. */
  around: 'Before and next',
  edit: 'Edit this page',
  language: 'Language',
  /** What the button for light and dark says, one for each choice. */
  light: 'Theme: light',
  dark: 'Theme: dark',
  device: 'Theme: as the device',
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

const bangla: Texts = {
  skip: 'মূল লেখায় যান',
  menu: 'মেনু',
  main: 'প্রধান',
  pages: 'সব পাতা',
  onThisPage: 'এই পাতায়',
  before: 'আগের পাতা',
  next: 'পরের পাতা',
  around: 'আগের ও পরের পাতা',
  edit: 'এই পাতা সম্পাদনা করুন',
  language: 'ভাষা',
  light: 'থিম: হালকা',
  dark: 'থিম: গাঢ়',
  device: 'থিম: ডিভাইসের মতো',
  copy: 'কপি',
  copied: 'কপি হয়েছে',
  notCopied: 'কপি করা যায়নি। লেখাটি এখন নির্বাচিত।',
  code: 'কোড',
  table: 'ছক',
  tabs: 'একটি বেছে নিন',
  example: 'উদাহরণ',
  failed: 'এই উদাহরণটি কাজ করছে না।',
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

const known: Record<string, Texts> = { en: english, bn: bangla };

/** The texts for a language, with those of the settings in place of ours. What nobody gave is in English. */
export function textsFor(code: string, own: Partial<Texts> = {}): Texts {
  return { ...(known[new Intl.Locale(code).language] ?? english), ...own };
}
