import { describe, expect, it } from 'vitest';
import {
  categoryPathLabel,
  domainMatchesAppTags,
  domainMatchesCategoryFilters,
  getAppTags,
  getCategorySlugs,
  matchesCategoryPath,
  normalizeAppTags,
  normalizeCategorySlugs,
} from '../atstore-category-types';

describe('atstore-category-types', () => {
  it('returns prior-tested AT Store category paths instead of decomposing them', () => {
    expect(
      getCategorySlugs({
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation', 'apps/bluesky/moderation'],
      }),
    ).toEqual(['apps/bluesky/moderation']);
    expect(
      getCategorySlugs({ categorySlugs: ['tools/scheduling', 'tools/analytics'] }),
    ).toEqual(['tools/scheduling', 'tools/analytics']);
    expect(getCategorySlugs({ categorySlugs: ['apps'] })).toEqual(['apps']);
    expect(getCategorySlugs({ externalAppInfoCategorySlugs: ['apps/teal-fm/analyser'] })).toEqual([
      'apps/teal-fm/analyser',
    ]);
    expect(
      getCategorySlugs({
        appInfoSources: ['manual'],
        atstorePublishedByDeveloper: true,
        categorySlugs: ['tools'],
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      }),
    ).toEqual(['apps/bluesky/moderation']);
    expect(
      getCategorySlugs({
        appInfoSources: ['manual'],
        atstorePublishedByDeveloper: false,
        categorySlugs: ['tools'],
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      }),
    ).toEqual(['tools']);
  });

  it('normalizes category slugs and formats full path labels', () => {
    expect(normalizeCategorySlugs(['apps/bluesky', 'apps/bluesky', 'Invalid', 123, 'protocol/pds'])).toEqual([
      'apps/bluesky',
      'protocol/pds',
    ]);
    expect(categoryPathLabel('apps/bluesky/moderation')).toBe('Apps / Bluesky / Moderation');
    expect(categoryPathLabel('protocol/pds')).toBe('Protocol / Pds');
    expect(categoryPathLabel('Invalid Slug')).toBe('');
  });

  it('normalizes app tags by trimming, lowercasing, dropping empties and duplicates', () => {
    expect(normalizeAppTags([' Photo ', 'photo', '', null, 'VIDEO', 42, 'photo'])).toEqual([
      'photo',
      'video',
    ]);
    expect(normalizeAppTags(undefined)).toEqual([]);
    expect(normalizeAppTags(['a'.repeat(51), 'ok'])).toEqual(['ok']);
    expect(normalizeAppTags(Array.from({ length: 35 }, (_, index) => `tag-${index}`))).toHaveLength(30);
  });

  it('applies normalized app tags from the external cache', () => {
    expect(getAppTags({ externalAppInfoAppTags: [' Photo ', 'photo', 'VIDEO'] })).toEqual([
      'photo',
      'video',
    ]);
    expect(getAppTags({})).toEqual([]);
  });

  it('matches a category path against exact paths and descendants only', () => {
    expect(matchesCategoryPath('apps/bluesky/moderation', 'apps/bluesky/moderation')).toBe(true);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'apps/bluesky')).toBe(true);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'apps')).toBe(true);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'apps/bluesky/mod')).toBe(false);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'apps/bluesky2')).toBe(false);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'tools')).toBe(false);
    expect(matchesCategoryPath('apps/bluesky/moderation', 'invalid path')).toBe(false);
  });

  it('matches domains against selected category filters using any selected path', () => {
    const domain = { externalAppInfoCategorySlugs: ['apps/bluesky/moderation', 'protocol/pds'] };
    expect(domainMatchesCategoryFilters(domain, [])).toBe(true);
    expect(domainMatchesCategoryFilters(domain, undefined)).toBe(true);
    expect(domainMatchesCategoryFilters(domain, ['apps/bluesky'])).toBe(true);
    expect(domainMatchesCategoryFilters(domain, ['protocol'])).toBe(true);
    expect(domainMatchesCategoryFilters(domain, ['tools', 'protocol/pds'])).toBe(true);
    expect(domainMatchesCategoryFilters(domain, ['tools'])).toBe(false);
    expect(domainMatchesCategoryFilters(domain, ['invalid path'])).toBe(true);
  });

  it('matches domains against selected app tags using any selected tag', () => {
    const domain = { externalAppInfoAppTags: [' Photo ', 'video'] };
    expect(domainMatchesAppTags(domain, [])).toBe(true);
    expect(domainMatchesAppTags(domain, ['PHOTO'])).toBe(true);
    expect(domainMatchesAppTags(domain, ['video', 'audio'])).toBe(true);
    expect(domainMatchesAppTags(domain, ['audio'])).toBe(false);
  });
});
