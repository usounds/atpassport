import { describe, expect, it } from 'vitest';
import {
  buildCategoryTree,
  buildTagOptions,
  countCategoryTreeNodes,
  flattenCategoryTree,
  formatCategorySegment,
  formatCategoryTrail,
  matchesCategory,
  matchesCategorySearch,
  matchesTagSearch,
  normalizeSelectedCategories,
  normalizeSelectedTags,
  type CategoryTreeNode,
  type CategoryTranslator,
} from '../directory-filters';

const jaTranslator: CategoryTranslator = (key) => {
  if (key === 'category_root_apps') return 'アプリ';
  if (key === 'category_root_protocol') return 'プロトコル';
  return key;
};

function childSlugs(nodes: readonly CategoryTreeNode[]): string[] {
  return nodes.map((node) => node.slug);
}

describe('directory-filters', () => {
  it('formats category segments with Title Case, spaces, and acronyms', () => {
    expect(formatCategorySegment('bluesky')).toBe('Bluesky');
    expect(formatCategorySegment('teal-fm')).toBe('Teal Fm');
    expect(formatCategorySegment('pds')).toBe('PDS');
    expect(formatCategorySegment('rss')).toBe('RSS');
    expect(formatCategorySegment('api')).toBe('API');
    expect(formatCategorySegment('oauth')).toBe('OAuth');
    expect(formatCategorySegment('atproto')).toBe('ATProto');
    expect(formatCategorySegment('cli')).toBe('CLI');
    expect(formatCategorySegment('sdk')).toBe('SDK');
  });

  it('formats category trails with localized roots and omitted apps prefix', () => {
    expect(formatCategoryTrail('apps/bluesky/client', jaTranslator)).toBe('Bluesky / Client');
    expect(formatCategoryTrail('apps/social', jaTranslator)).toBe('Social');
    expect(formatCategoryTrail('apps', jaTranslator)).toBe('アプリ');
    expect(formatCategoryTrail('protocol/pds', jaTranslator)).toBe('プロトコル / PDS');
    expect(formatCategoryTrail('protocol/api/oauth', jaTranslator)).toBe('プロトコル / API / OAuth');
    expect(formatCategoryTrail('tools/scheduling', jaTranslator)).toBe('Tools / Scheduling');
    expect(formatCategoryTrail('apps/bluesky/client')).toBe('Bluesky / Client');
    expect(formatCategoryTrail('protocol/pds')).toBe('Protocol / PDS');
    expect(formatCategoryTrail('not a slug')).toBe('not a slug');
  });

  it('builds a category tree with ancestor prefixes, deduplicated counts, and ordering', () => {
    const tree = buildCategoryTree([
      {
        externalAppInfoCategorySlugs: [
          'apps/bluesky/client',
          'apps/bluesky/moderation',
          'apps/bluesky/client',
        ],
      },
      {
        externalAppInfoCategorySlugs: ['apps/bluesky/client', 'protocol/pds'],
      },
      {
        externalAppInfoCategorySlugs: ['protocol/api/oauth'],
      },
      {
        externalAppInfoCategorySlugs: ['tools/scheduling', 'media'],
      },
    ], jaTranslator);

    expect(childSlugs(tree)).toEqual(['apps', 'protocol', 'media', 'tools']);
    expect(countCategoryTreeNodes(tree)).toBe(11);

    const apps = tree[0];
    expect(apps).toMatchObject({ slug: 'apps', label: 'アプリ', depth: 0, count: 2 });
    expect(childSlugs(apps.children)).toEqual(['apps/bluesky']);
    const bluesky = apps.children[0];
    expect(bluesky).toMatchObject({ slug: 'apps/bluesky', label: 'Bluesky', depth: 1, count: 2 });
    expect(childSlugs(bluesky.children)).toEqual([
      'apps/bluesky/client',
      'apps/bluesky/moderation',
    ]);
    expect(bluesky.children[0]).toMatchObject({ count: 2, depth: 2 });
    expect(bluesky.children[1]).toMatchObject({ count: 1, depth: 2 });

    const protocol = tree[1];
    expect(protocol).toMatchObject({ slug: 'protocol', label: 'プロトコル', count: 2 });
    expect(childSlugs(protocol.children)).toEqual(['protocol/api', 'protocol/pds']);
    expect(protocol.children[0]).toMatchObject({ count: 1 });
    expect(protocol.children[0].children[0]).toMatchObject({
      slug: 'protocol/api/oauth',
      label: 'OAuth',
    });
    expect(protocol.children[1]).toMatchObject({ slug: 'protocol/pds', label: 'PDS', count: 1 });

    const flat = flattenCategoryTree(tree);
    expect(flat.map((node) => node.slug)).toContain('media');
    expect(flat.map((node) => node.slug)).toContain('tools/scheduling');
  });

  it('sorts sibling nodes by count descending and then label ascending', () => {
    const tree = buildCategoryTree([
      { externalAppInfoCategorySlugs: ['apps/zeta', 'apps/alpha'] },
      { externalAppInfoCategorySlugs: ['apps/alpha', 'apps/beta'] },
    ]);
    expect(childSlugs(tree[0].children)).toEqual(['apps/alpha', 'apps/beta', 'apps/zeta']);
  });

  it('normalizes selected categories as an antichain and keeps unknown valid slugs', () => {
    expect(normalizeSelectedCategories([
      'apps/bluesky/client',
      'apps/bluesky',
      'apps/bluesky/moderation',
      'protocol/pds',
      'apps/bluesky',
      'unknown/path',
      'Invalid Slug',
      'Unknown/Path',
      '../bad',
    ])).toEqual(['apps/bluesky', 'protocol/pds', 'unknown/path']);
    expect(normalizeSelectedCategories(null)).toEqual([]);
    expect(normalizeSelectedCategories(undefined)).toEqual([]);
    expect(normalizeSelectedCategories('apps' as unknown as string[])).toEqual([]);
  });

  it('normalizes selected tags with the same rules as app tags, then sorts', () => {
    expect(normalizeSelectedTags([' Video ', 'PHOTO', '', 'video', 'Audio', 'photo'])).toEqual([
      'audio',
      'photo',
      'video',
    ]);
    expect(normalizeSelectedTags(null)).toEqual([]);
    expect(normalizeSelectedTags(undefined)).toEqual([]);
    const longTag = 'a'.repeat(51);
    expect(normalizeSelectedTags([longTag, 'ok', 'OK'])).toEqual(['ok']);
    expect(normalizeSelectedTags(['a'.repeat(50)])).toEqual(['a'.repeat(50)]);

    const manyTags = Array.from({ length: 35 }, (_, index) => `tag-${String(index + 1).padStart(2, '0')}`);
    const normalizedMany = normalizeSelectedTags(manyTags);
    expect(normalizedMany).toHaveLength(30);
    expect(normalizedMany).toContain('tag-01');
    expect(normalizedMany).toContain('tag-30');
    expect(normalizedMany).not.toContain('tag-31');
    expect(normalizedMany).not.toContain('tag-35');
  });

  it('matches category filters against descendants without prefix false positives', () => {
    expect(matchesCategory('apps/bluesky', 'apps/bluesky/client')).toBe(true);
    expect(matchesCategory('apps/bluesky/client', 'apps/bluesky')).toBe(false);
    expect(matchesCategory('apps/bluesky', 'apps/bluesky')).toBe(true);
    expect(matchesCategory('apps/bluesky', 'apps/bluesky2')).toBe(false);
    expect(matchesCategory('apps', 'apps/bluesky/moderation')).toBe(true);
    expect(matchesCategory('invalid path', 'apps/bluesky')).toBe(false);
  });

  it('builds tag options with unique per-domain counts and stable ordering', () => {
    expect(buildTagOptions([
      { externalAppInfoAppTags: ['photo', 'Photo', 'video', ''] },
      { externalAppInfoAppTags: ['photo', 'photo'] },
      { externalAppInfoAppTags: ['audio', 'video'] },
      {},
    ])).toEqual([
      { tag: 'photo', count: 2 },
      { tag: 'video', count: 2 },
      { tag: 'audio', count: 1 },
    ]);
  });

  it('matches category and tag search queries case-insensitively', () => {
    const tree = buildCategoryTree([
      { externalAppInfoCategorySlugs: ['apps/bluesky/moderation'] },
    ], jaTranslator);
    const moderation = tree[0].children[0].children[0];
    expect(matchesCategorySearch(moderation, 'MODER')).toBe(true);
    expect(matchesCategorySearch(moderation, 'blue')).toBe(true);
    expect(matchesCategorySearch(moderation, 'apps/bluesky/moderation')).toBe(true);
    expect(matchesCategorySearch(tree[0], 'アプリ')).toBe(true);
    expect(matchesCategorySearch(moderation, 'protocol')).toBe(false);
    expect(matchesTagSearch('Photo', 'pho')).toBe(true);
    expect(matchesTagSearch('photo', 'VID')).toBe(false);
  });
});
