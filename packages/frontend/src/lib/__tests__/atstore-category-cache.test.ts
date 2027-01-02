import { beforeEach, describe, expect, it, vi } from 'vitest';
import { after } from 'next/server';
import {
  lookupExternalDeveloperVerifications,
  mergeAppInfoResults,
} from '../atstore';
import { lookupTokimekiAtmosphereByDomain } from '../tokimeki-atmosphere';
import type { VerifiedDomain } from '../security';
import { db } from '../db';
import { scheduleAtStoreCategoryRefresh } from '../atstore-category-cache';

vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('../atstore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../atstore')>();
  return {
    ...actual,
    lookupExternalDeveloperVerifications: vi.fn(),
    mergeAppInfoResults: vi.fn(actual.mergeAppInfoResults),
  };
});
vi.mock('../tokimeki-atmosphere', () => ({
  lookupTokimekiAtmosphereByDomain: vi.fn(),
}));
vi.mock('../db', () => ({ db: { send: vi.fn() }, VERIFIED_DOMAINS_TABLE_NAME: 'verified-domains' }));

const domain: VerifiedDomain = {
  appInfoSources: ['atstore'],
  domain: 'skyblur.uk',
  verifiedByDid: 'did:plc:dev',
  status: 'approved',
  verifiedAt: '2026-12-29T00:00:00Z',
  method: 'oauth',
};

describe('at-store category & verification cache', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refreshes external verifications even when appInfoSources is manual without overwriting manual fields when AT Store is not developer-approved', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: false,
      tokimeki: true,
      atStoreResult: { found: false, data: null },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      appInfoSources: ['manual'],
      description: 'Manual description',
      categorySlugs: ['tools'],
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupTokimekiAtmosphereByDomain).not.toHaveBeenCalled();
    expect(lookupExternalDeveloperVerifications).toHaveBeenCalledExactlyOnceWith('skyblur.uk', 'oauth');
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #verCheckedAt = :verCheckedAt, #publishedByDev = :publishedByDev, #tokimekiVerified = :tokimekiVerified',
      ExpressionAttributeValues: expect.objectContaining({
        ':publishedByDev': false,
        ':tokimekiVerified': true,
      }),
    }) }));
  });

  it('caches AT Store metadata automatically for manual-mode domains that are developer-approved on AT Store without overwriting appInfoSources', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: true,
      tokimeki: false,
      atStoreResult: {
        found: true,
        data: {
          uri: 'at://did:plc:dev/fyi.atstore.listing.detail/skyblur',
          name: 'Skyblur',
          description: 'Short AT Store tagline',
          fullDescription: 'Full AT Store description',
          iconUrl: 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg',
          heroImageUrl: 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/cover@jpeg',
          screenshotUrls: ['https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/shot@jpeg'],
          localized: null,
          publishedByDeveloper: true,
          categorySlugs: ['apps/bluesky/moderation'],
          appTags: ['photo', 'video'],
          oauthClientId: null,
          externalUrl: 'https://skyblur.uk/',
        },
      },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      appInfoSources: ['manual'],
      description: 'Manual description',
      categorySlugs: ['tools'],
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupTokimekiAtmosphereByDomain).not.toHaveBeenCalled();
    const input = vi.mocked(db.send).mock.calls[0][0].input as { ExpressionAttributeValues?: Record<string, unknown> };
    const values = input.ExpressionAttributeValues;
    expect(values).toMatchObject({
      ':sourcesKey': 'atstore',
      ':externalAppInfoName': 'Skyblur',
      ':externalAppInfoDesc': 'Short AT Store tagline',
      ':fullDesc': 'Full AT Store description',
      ':heroImageUrl': 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/cover@jpeg',
      ':screenshots': ['https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/shot@jpeg'],
      ':slugs': ['apps/bluesky/moderation'],
      ':appTags': ['photo', 'video'],
      ':publishedByDev': true,
      ':tokimekiVerified': false,
    });
    expect(values).not.toHaveProperty(':appInfoSources');
    expect(values).not.toHaveProperty(':description');
  });

  it('backfills verified external metadata for a legacy domain without a saved source preference', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: true, tokimeki: false,
      atStoreResult: { found: true, data: {
        uri: null, name: 'Skyblur', description: 'Spoiler protection',
        fullDescription: 'Full description', externalUrl: 'https://skyblur.uk/',
        categorySlugs: ['apps/bluesky/moderation'], appTags: [], oauthClientId: null,
        iconUrl: null, heroImageUrl: 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/cover@jpeg',
        screenshotUrls: ['https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/screenshot@jpeg'], localized: null,
        publishedByDeveloper: true,
      } },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain, appInfoSources: undefined,
      atstorePublishedByDeveloper: true, tokimekiVerifiedByDeveloper: false,
      externalVerificationsCheckedAt: Date.now(),
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      ExpressionAttributeValues: expect.objectContaining({
        ':appInfoSources': ['atstore'], ':externalAppInfoName': 'Skyblur',
        ':externalAppInfoDesc': 'Spoiler protection', ':fullDesc': 'Full description',
        ':heroImageUrl': 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/cover@jpeg',
        ':screenshots': ['https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/screenshot@jpeg'],
      }),
    }) }));
  });

  it('does not fetch when both app info and external verifications are fresh', () => {
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: false,
      tokimekiVerifiedByDeveloper: false,
    }]);
    expect(after).not.toHaveBeenCalled();
    expect(lookupExternalDeveloperVerifications).not.toHaveBeenCalled();
  });

  it('refreshes cached app info when the app tags field is missing', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: false,
      tokimeki: false,
      atStoreResult: { found: false, data: null },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      atstorePublishedByDeveloper: false,
      tokimekiVerifiedByDeveloper: false,
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupExternalDeveloperVerifications).toHaveBeenCalledTimes(1);
    const input = vi.mocked(db.send).mock.calls[0][0].input as { ExpressionAttributeValues?: Record<string, unknown> };
    expect(input.ExpressionAttributeValues).toMatchObject({ ':appTags': [] });
  });

  it('merges TOKIMEKI and at-store app info when both sources are enabled without duplicating at-store requests', async () => {
    const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg';
    const localized = { en: { name: 'Skyblur', description: 'Spoiler guard' } };
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: true,
      tokimeki: true,
      atStoreResult: {
        found: true,
        data: {
          uri: 'at://did:plc:dev/fyi.atstore.listing.detail/skyblur',
          name: 'Skyblur',
          description: 'Short EN',
          fullDescription: 'Full EN',
          iconUrl: null,
          localized: null,
          fieldSources: {
            name: 'atstore',
            description: 'atstore',
            fullDescription: 'atstore',
          },
          publishedByDeveloper: true,
          categorySlugs: ['apps/bluesky/moderation'],
          appTags: ['photo'],
          oauthClientId: null,
          externalUrl: 'https://skyblur.uk/',
        },
      },
    });
    vi.mocked(lookupTokimekiAtmosphereByDomain).mockResolvedValueOnce({
      found: true,
      data: {
        uri: 'at://did:plc:dev/tech.tokimeki.atmosphere.service/r1',
        name: 'Skyblur',
        description: '短い説明',
        fullDescription: '詳しい説明',
        iconUrl,
        localized,
        categorySlugs: ['social'],
        externalUrl: 'https://skyblur.uk/ja',
        verifiedByDeveloper: true,
      },
    });
    scheduleAtStoreCategoryRefresh([{ ...domain, appInfoSources: ['atstore', 'tokimeki'] }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupExternalDeveloperVerifications).toHaveBeenCalledTimes(1);
    expect(lookupTokimekiAtmosphereByDomain).toHaveBeenCalledExactlyOnceWith('skyblur.uk', 'oauth');
    expect(mergeAppInfoResults).toHaveBeenCalledTimes(1);
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      ExpressionAttributeValues: expect.objectContaining({
        ':slugs': ['apps/bluesky/moderation'],
        ':appTags': ['photo'],
        ':iconUrl': iconUrl,
        ':fullDesc': '詳しい説明',
        ':localized': {
          en: {
            ...localized.en,
            source: 'tokimeki',
          },
        },
        ':fieldSources': {
          name: 'tokimeki',
          description: 'tokimeki',
          fullDescription: 'tokimeki',
          iconUrl: 'tokimeki',
        },
        ':publishedByDev': true,
        ':tokimekiVerified': true,
      }),
    }) }));
  });

  it('keeps cached verification flags when external lookups are unavailable', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: undefined,
      tokimeki: undefined,
      atStoreResult: { found: false, unavailable: true, data: null },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      externalAppInfoIconUrl: 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg',
      externalAppInfoFullDescription: 'Existing',
      externalAppInfoLocalized: null,
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: true,
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #verCheckedAt = :verCheckedAt',
    }) }));
  });
});
