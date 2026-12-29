import { beforeEach, describe, expect, it, vi } from 'vitest';
import { after } from 'next/server';
import {
  lookupAppInfoBySource,
  lookupExternalDeveloperVerifications,
} from '../atstore';
import type { VerifiedDomain } from '../security';
import { db } from '../db';
import { scheduleAtStoreCategoryRefresh } from '../atstore-category-cache';

vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('../atstore', () => ({
  lookupAppInfoBySource: vi.fn(),
  lookupExternalDeveloperVerifications: vi.fn(),
}));
vi.mock('../db', () => ({ db: { send: vi.fn() }, VERIFIED_DOMAINS_TABLE_NAME: 'verified-domains' }));

const domain: VerifiedDomain = {
  appInfoSource: 'atstore',
  domain: 'skyblur.uk',
  verifiedByDid: 'did:plc:dev',
  status: 'approved',
  verifiedAt: '2026-12-29T00:00:00Z',
  method: 'oauth',
};

describe('at-store category & verification cache', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refreshes external verifications even when appInfoSource is manual without overwriting manual fields', async () => {
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: true,
      tokimeki: true,
      atStoreResult: { found: false, data: null },
    });
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      appInfoSource: 'manual',
      description: 'Manual description',
      categorySlugs: ['tools'],
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupAppInfoBySource).not.toHaveBeenCalled();
    expect(lookupExternalDeveloperVerifications).toHaveBeenCalledExactlyOnceWith('skyblur.uk', 'oauth');
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #verCheckedAt = :verCheckedAt, #publishedByDev = :publishedByDev, #tokimekiVerified = :tokimekiVerified',
      ExpressionAttributeValues: expect.objectContaining({
        ':publishedByDev': true,
        ':tokimekiVerified': true,
      }),
    }) }));
  });

  it('does not fetch when both app info and external verifications are fresh', () => {
    scheduleAtStoreCategoryRefresh([{
      ...domain,
      atstoreCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      atstoreIconUrl: null,
      atstoreFullDescription: null,
      atstoreLocalized: null,
      atstorePublishedByDeveloper: false,
      tokimekiVerifiedByDeveloper: false,
    }]);
    expect(after).not.toHaveBeenCalled();
    expect(lookupExternalDeveloperVerifications).not.toHaveBeenCalled();
  });

  it('refreshes TOKIMEKI app info independently from external verifications', async () => {
    const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg';
    const localized = { en: { name: 'Skyblur', description: 'Spoiler guard' } };
    vi.mocked(lookupExternalDeveloperVerifications).mockResolvedValueOnce({
      atstore: false,
      tokimeki: true,
      atStoreResult: { found: false, data: null },
    });
    vi.mocked(lookupAppInfoBySource).mockResolvedValueOnce({
      found: true,
      data: {
        uri: null, name: 'Skyblur', description: 'Short', fullDescription: 'Full details',
        iconUrl, localized, publishedByDeveloper: null, externalUrl: 'https://skyblur.uk/',
        categorySlugs: ['social'], oauthClientId: null,
      },
    });
    scheduleAtStoreCategoryRefresh([{ ...domain, appInfoSource: 'tokimeki' }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupAppInfoBySource).toHaveBeenCalledExactlyOnceWith('tokimeki', 'skyblur.uk', 'oauth', false);
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      ExpressionAttributeValues: expect.objectContaining({
        ':slugs': ['social'],
        ':iconUrl': iconUrl,
        ':fullDesc': 'Full details',
        ':localized': localized,
        ':publishedByDev': false,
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
      atstoreCategorySlugs: ['apps/bluesky/moderation'],
      atstoreIconUrl: 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg',
      atstoreFullDescription: 'Existing',
      atstoreLocalized: null,
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: true,
    }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #checkedAt = :checkedAt, #verCheckedAt = :verCheckedAt',
    }) }));
  });
});
