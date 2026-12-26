import { symlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config/index.js';
import { findPages } from '../src/pages/find.js';
import { folder, settings } from './folder.js';

async function find(files: Record<string, string>, config?: unknown) {
  const root = folder(config ? { ...files, 'press.config.js': settings(config) } : files);
  const { pages, problems } = findPages(await readConfig(root));
  return {
    pages,
    problems,
    paths: pages.map(({ path }) => path),
    files: pages.map(({ file }) => relative(root, file)),
  };
}

describe('pages', () => {
  it('have an address, a title, a description, headings and a language', async () => {
    const { pages } = await find({ 'docs/first-steps.md': '# First\n\nHello.' });
    expect(pages).toMatchObject([
      {
        path: '/first-steps/',
        title: 'First',
        description: 'Hello.',
        headings: [{ level: 1, text: 'First', id: 'first' }],
        language: 'en',
      },
    ]);
  });

  it('are named after the file without a heading', async () => {
    const files = { 'docs/index.md': '', 'docs/first-steps.md': '', 'docs/forms/README.md': 'x', 'docs/বই_১.md': '' };
    const titles = (await find(files, { title: 'Tea' })).pages.map(({ title }) => title);
    expect(titles).toEqual(['Tea', 'First steps', 'Forms', 'বই ১']);
    expect((await find({ 'docs/index.md': '' })).pages[0]?.title).toBe('Home');
  });

  it('are not read in a folder that press made, wherever it is', async () => {
    const { paths, problems } = await find(
      {
        'docs/a.md': '',
        'docs/site/.bspress': '{}',
        'docs/site/a.md': '',
        'docs/site/b/c.md': '',
        // A source that is in such a folder itself is one all the same.
        'docs/api/.bspress': '{}',
        'docs/api/x.md': '',
      },
      {
        sources: [
          { from: 'docs', at: '/' },
          { from: 'docs/api', at: '/api' },
        ],
      },
    );
    expect(paths).toEqual(['/a/', '/api/x/']);
    expect(problems).toEqual([]);
  });

  it('take index.md and README.md as the page of their folder', async () => {
    const { paths } = await find({
      'docs/README.md': '',
      'docs/a/index.md': '',
      'docs/a/b/readme.md': '',
      'docs/a/c.md': '',
    });
    expect(paths).toEqual(['/', '/a/', '/a/b/', '/a/c/']);
  });

  it('leave out hidden files, installed packages and what is no guide', async () => {
    const files = {
      'docs/a.md': '',
      'docs/.x/b.md': '',
      'docs/...md': '',
      'docs/node_modules/c.md': '',
      'docs/d.txt': '',
    };
    expect((await find(files)).paths).toEqual(['/a/']);
  });

  it('are not found through links to other places', async () => {
    const root = folder({ 'docs/a.md': '', 'other/b.md': '', 'c.md': '' });
    symlinkSync(join(root, 'other'), join(root, 'docs/other'));
    symlinkSync(join(root, 'c.md'), join(root, 'docs/c.md'));
    expect(findPages(await readConfig(root)).pages.map(({ path }) => path)).toEqual(['/a/']);
  });

  it('may have any name', async () => {
    const { paths } = await find({
      'docs/a b.md': '',
      'docs/c#d?.md': '',
      'docs/100%.md': '',
      'docs/%2e%2e.md': '',
      'docs/বই.md': '',
    });
    expect(paths.sort()).toEqual(
      ['/%252e%252e/', '/100%25/', '/a%20b/', '/c%23d%3F/', `/${encodeURIComponent('বই')}/`].sort(),
    );
  });

  it('come in the order of their names, numbers as numbers', async () => {
    const { paths } = await find({ 'docs/10-b.md': '', 'docs/2-a.md': '', 'docs/2-a/x.md': '', 'docs/index.md': '' });
    expect(paths).toEqual(['/', '/2-a/', '/2-a/x/', '/10-b/']);
  });

  it('come in the order of the settings', async () => {
    const files = {
      'g/a.md': '',
      'g/b.md': '',
      'g/c/index.md': '',
      'g/index.md': '',
      'g/bn/a.md': '',
      'g/bn/b.md': '',
      'ui/a.md': '',
    };
    const { paths, problems } = await find(files, {
      sources: [
        { from: 'ui', at: '/ui' },
        { from: 'g', at: '/' },
      ],
      side: {
        '/': [
          { text: 'One', pages: ['c'] },
          { text: 'Two', pages: ['b', 'index'] },
        ],
      },
      languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } },
    });
    expect(problems).toEqual([]);
    const bangla = ['/bn/ui/a/', '/bn/c/', '/bn/b/', '/bn/', '/bn/a/'];
    expect(paths).toEqual(['/ui/a/', '/c/', '/b/', '/', '/a/', ...bangla]);
  });

  it('must be there when the settings name them', async () => {
    const { problems } = await find({ 'docs/a.md': '' }, { side: { '/': [{ text: 'One', pages: ['a', 'chekbox'] }] } });
    expect(problems).toEqual([
      { file: 'press.config.js', message: '"side./" names "chekbox", but there is no such page' },
    ]);
  });

  it('have a language by their folder, first in the address', async () => {
    const { pages } = await find(
      { 'ui/a.md': '', 'ui/bn/a.md': '', 'ui/bnx/a.md': '', 'g/ar/b.md': '' },
      {
        sources: [
          { from: 'ui', at: '/ui' },
          { from: 'g', at: '/' },
        ],
        languages: { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' }, ar: { name: 'العربية', from: 'ar' } },
      },
    );
    // The third is there in each language: its own, or what it stands in for.
    expect(pages.map(({ path, language, original }) => [path, language, original?.path])).toEqual([
      ['/ui/a/', 'en', undefined],
      ['/ui/bnx/a/', 'en', undefined],
      ['/bn/ui/a/', 'bn', undefined],
      ['/bn/ui/bnx/a/', 'bn', '/ui/bnx/a/'],
      ['/ar/ui/a/', 'ar', '/ui/a/'],
      ['/ar/ui/bnx/a/', 'ar', '/ui/bnx/a/'],
      ['/ar/b/', 'ar', undefined],
    ]);
  });

  it('must have the same capitals in every language', async () => {
    const languages = {
      ...{ en: { name: 'English' }, 'pt-BR': { name: 'Português', from: 'pt' }, bn: { name: 'বাংলা', from: 'bn' } },
    };
    const files = { 'docs/Select.md': '', 'docs/pt/select.md': '', 'docs/bn/Select.md': '', 'docs/bn/x.md': '' };
    const { paths, problems } = await find({ ...files, 'docs/pt/X.md': '' }, { languages });
    expect(problems).toEqual([
      {
        file: 'docs/pt/select.md',
        message: 'is no translation of docs/Select.md, since their names differ in capitals',
      },
      { file: 'docs/bn/x.md', message: 'is no translation of docs/pt/X.md, since their names differ in capitals' },
    ]);
    expect(paths).toHaveLength(5);
  });

  it('that share an address are told once, not again for each language', async () => {
    const languages = { en: { name: 'English' }, bn: { name: 'বাংলা', from: 'bn' } };
    const files = { 'docs/a.md': '', 'docs/a/index.md': '', 'docs/bn/x.md': '' };
    expect((await find(files, { languages })).problems).toHaveLength(1);
  });

  it.each([
    [{ 'docs/a.md': '', 'docs/a/index.md': '' }, ['docs/a.md', 'docs/a/index.md'], '/a/'],
    [{ 'docs/README.md': '', 'docs/index.md': '' }, ['docs/README.md', 'docs/index.md'], '/'],
  ])('cannot share an address: %j', async (files, [one, two], path) => {
    const { problems } = await find(files as Record<string, string>);
    expect(problems).toHaveLength(1);
    const text = `${problems[0]?.file} ${problems[0]?.message}`;
    for (const part of [one, two, path]) expect(text).toContain(part);
  });

  it('cannot share an address across sources, also when only capitals differ', async () => {
    const { problems } = await find(
      { 'docs/ui/Select.md': '', 'ui/select.md': '' },
      {
        sources: [
          { from: join('docs'), at: '/' },
          { from: 'ui', at: '/ui' },
        ],
      },
    );
    expect(problems).toHaveLength(1);
  });
});
