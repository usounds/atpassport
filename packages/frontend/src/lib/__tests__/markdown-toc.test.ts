import { describe, expect, it } from 'vitest';
import { extractMarkdownToc } from '../markdown-toc';
import { getMarkdownContent } from '../markdown';

describe('extractMarkdownToc', () => {
  it('extracts H2 and H3 only in document order with 1-based line numbers', () => {
    const content = [
      '# H1',
      '',
      '## First',
      '',
      '### Second',
      '',
      '#### Fourth',
      '',
      '## Third',
    ].join('\n');

    const { items, headingIdsByLine } = extractMarkdownToc(content);

    expect(items).toEqual([
      { id: 'first', text: 'First', level: 2, line: 3 },
      { id: 'second', text: 'Second', level: 3, line: 5 },
      { id: 'third', text: 'Third', level: 2, line: 9 },
    ]);
    expect(headingIdsByLine).toEqual(
      new Map([
        [3, 'first'],
        [5, 'second'],
        [9, 'third'],
      ])
    );
  });

  it('ignores headings inside fenced code blocks', () => {
    const content = [
      '```markdown',
      '## Not a heading',
      '### Also not a heading',
      '```',
      '## Real Heading',
    ].join('\n');

    const { items } = extractMarkdownToc(content);

    expect(items).toEqual([
      { id: 'real-heading', text: 'Real Heading', level: 2, line: 5 },
    ]);
  });

  it('keeps a trailing # in heading text such as C#', () => {
    const content = ['## C#'].join('\n');

    const { items } = extractMarkdownToc(content);

    expect(items).toEqual([{ id: 'c', text: 'C#', level: 2, line: 1 }]);
  });

  it('supports indented ATX headings and Setext H2 headings', () => {
    const content = [
      '   ### Indented Heading',
      '',
      'Setext Heading',
      '--------------',
      '',
      'Sub setext',
      '---',
    ].join('\n');

    const { items } = extractMarkdownToc(content);

    expect(items).toEqual([
      { id: 'indented-heading', text: 'Indented Heading', level: 3, line: 1 },
      { id: 'setext-heading', text: 'Setext Heading', level: 2, line: 3 },
      { id: 'sub-setext', text: 'Sub setext', level: 2, line: 6 },
    ]);
  });

  it('builds Japanese slugs with NFC normalization, Unicode preservation, symbol removal and space-to-hyphen', () => {
    const nfdHeading = 'ガイド'.normalize('NFD');
    const content = [
      `## ${nfdHeading}`,
      '',
      '## 見出し テスト: 記号！ を除去',
      '',
      '##   Hello   World -- Again  ',
      '',
      '## - Leading -',
      '',
      '## !!!',
    ].join('\n');

    const { items } = extractMarkdownToc(content);

    expect(items.map((item) => item.id)).toEqual([
      'ガイド',
      '見出し-テスト-記号-を除去',
      'hello-world-again',
      'leading',
      'section',
    ]);
    expect(items[0].id).toBe('ガイド'.normalize('NFC'));
    expect(items[0].id).not.toBe(nfdHeading);
  });

  // Duplicate suffix numbering intentionally starts at -2, unlike GitHub's -1.
  it.each([
    ['foo, foo, foo', ['foo', 'foo', 'foo'], ['foo', 'foo-2', 'foo-3']],
    ['foo, foo-2, foo', ['foo', 'foo-2', 'foo'], ['foo', 'foo-2', 'foo-3']],
    ['foo-2, foo, foo', ['foo-2', 'foo', 'foo'], ['foo-2', 'foo', 'foo-3']],
    ['foo-1, foo, foo', ['foo-1', 'foo', 'foo'], ['foo-1', 'foo', 'foo-2']],
    ['foo-2, foo, foo-2', ['foo-2', 'foo', 'foo-2'], ['foo-2', 'foo', 'foo-2-2']],
  ])(
    'resolves duplicate IDs starting at -2 (intentional non-GitHub spec) for %s',
    (_label, headings, expectedIds) => {
      const content = headings.map((heading) => `## ${heading}`).join('\n');

      const { items } = extractMarkdownToc(content);

      expect(items.map((item) => item.id)).toEqual(expectedIds);
    }
  );

  it('returns headingIdsByLine mapping every extracted heading line to its ID', () => {
    const content = ['## One', '', 'text', '', '### Two', '', '#### Four', '', '## One'].join('\n');

    const { items, headingIdsByLine } = extractMarkdownToc(content);

    expect(items.map((item) => item.line)).toEqual([1, 5, 9]);
    expect(headingIdsByLine.size).toBe(3);
    for (const item of items) {
      expect(headingIdsByLine.get(item.line)).toBe(item.id);
    }
    expect(headingIdsByLine.get(1)).toBe('one');
    expect(headingIdsByLine.get(5)).toBe('two');
    expect(headingIdsByLine.get(9)).toBe('one-2');
  });
});

describe('extractMarkdownToc with real developers-guide content', () => {
  it.each([
    {
      locale: 'ja',
      fragments: [
        '2-2-sdkを使う場合',
        '2-3-sdkを使わない場合',
        '2-4-開発者ポータル設定',
        '1-2-sdkを使わない場合',
      ],
      noteTitle: 'ドメイン確認まで含めて実装できます',
      h4Sample: 'ブラウザ（SPA）',
    },
    {
      locale: 'en',
      fragments: [
        '2-2-with-the-sdk',
        '2-3-without-the-sdk',
        '2-4-developer-portal-settings',
        '1-2-without-the-sdk',
      ],
      noteTitle: 'Add domain verification to the integration',
      h4Sample: 'Browser (SPA)',
    },
  ])(
    'extracts 14 unique headings and matches existing fragments ($locale)',
    async ({ locale, fragments, noteTitle, h4Sample }) => {
      const { content } = await getMarkdownContent('developers-guide', locale);

      const { items, headingIdsByLine } = extractMarkdownToc(content);

      expect(items).toHaveLength(14);
      expect(items.filter((item) => item.level === 2)).toHaveLength(4);
      expect(items.filter((item) => item.level === 3)).toHaveLength(10);

      const ids = items.map((item) => item.id);
      expect(new Set(ids).size).toBe(items.length);
      expect(ids).toEqual(expect.arrayContaining(fragments));

      expect(ids).not.toContain('developers-guide-note-title');
      expect(items.some((item) => item.text === noteTitle)).toBe(false);
      expect(items.some((item) => item.text === h4Sample)).toBe(false);
      expect(headingIdsByLine.size).toBe(items.length);
      for (const item of items) {
        expect(headingIdsByLine.get(item.line)).toBe(item.id);
      }
    }
  );
});
