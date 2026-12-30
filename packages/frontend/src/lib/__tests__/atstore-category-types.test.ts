import { describe, expect, it } from 'vitest';
import { categoryTagLabel, getCategoryTags } from '../atstore-category-types';

describe('atstore-category-types tags', () => {
  it('decomposes hierarchical slugs and omits redundant leading apps segment', () => {
    expect(getCategoryTags({ externalAppInfoCategorySlugs: ['apps/bluesky/moderation'] })).toEqual([
      'bluesky',
      'moderation',
    ]);
    expect(getCategoryTags({ categorySlugs: ['tools/scheduling', 'tools/analytics'] })).toEqual([
      'tools',
      'scheduling',
      'analytics',
    ]);
    expect(getCategoryTags({ categorySlugs: ['apps'] })).toEqual(['apps']);
    expect(getCategoryTags({ category: 'social' })).toEqual(['social']);
    expect(getCategoryTags({ externalAppInfoCategorySlugs: ['apps/teal-fm/analyser'] })).toEqual([
      'teal-fm',
      'analyser',
    ]);
  });

  it('formats kebab-case tags into readable labels', () => {
    expect(categoryTagLabel('bluesky')).toBe('Bluesky');
    expect(categoryTagLabel('teal-fm')).toBe('Teal Fm');
  });

  it('uses AT Store category slugs when developer-approved on AT Store even if appInfoSources is manual', () => {
    expect(
      getCategoryTags({
        appInfoSources: ['manual'],
        atstorePublishedByDeveloper: true,
        categorySlugs: ['tools'],
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      }),
    ).toEqual(['bluesky', 'moderation']);

    expect(
      getCategoryTags({
        appInfoSources: ['manual'],
        atstorePublishedByDeveloper: false,
        categorySlugs: ['tools'],
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      }),
    ).toEqual(['tools']);
  });
});

