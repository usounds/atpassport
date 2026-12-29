import { beforeEach, describe, expect, it, vi } from 'vitest';
import { after } from 'next/server';
import { lookupAtStoreByDomain } from '../atstore';
import type { VerifiedDomain } from '../security';
import { db } from '../db';
import { scheduleAtStoreCategoryRefresh } from '../atstore-category-cache';

vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('../atstore', () => ({ lookupAtStoreByDomain: vi.fn() }));
vi.mock('../db', () => ({ db: { send: vi.fn() }, VERIFIED_DOMAINS_TABLE_NAME: 'verified-domains' }));

const domain: VerifiedDomain = { atstoreLinked: true,
  domain: 'skyblur.uk', verifiedByDid: 'did:plc:dev', status: 'approved',
  verifiedAt: '2026-12-29T00:00:00Z', method: 'oauth',
};

describe('at-store category cache', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not contact at-store after unlinking', async () => {
    scheduleAtStoreCategoryRefresh([{ ...domain, atstoreLinked: false, atstoreCategorySlugs: ['tools'] }]);
    expect(after).not.toHaveBeenCalled();
  });

  it('does not fetch fresh categories', () => {
    scheduleAtStoreCategoryRefresh([{ ...domain, atstoreCategoriesCheckedAt: Date.now() }]);
    expect(after).not.toHaveBeenCalled();
    expect(lookupAtStoreByDomain).not.toHaveBeenCalled();
  });

  it('refreshes only registered domains and preserves the native slugs', async () => {
    vi.mocked(lookupAtStoreByDomain).mockResolvedValueOnce({ found: true, data: {
      uri: null, name: 'Skyblur', description: null, externalUrl: 'https://skyblur.uk/',
      categorySlugs: ['apps/bluesky/moderation'], oauthClientId: null,
    } });
    scheduleAtStoreCategoryRefresh([domain]);
    expect(lookupAtStoreByDomain).not.toHaveBeenCalled();
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(lookupAtStoreByDomain).toHaveBeenCalledExactlyOnceWith('skyblur.uk', 'oauth', false);
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #checkedAt = :checkedAt, #slugs = :slugs',
      ExpressionAttributeValues: expect.objectContaining({ ':slugs': ['apps/bluesky/moderation'], ':checkedAt': expect.any(Number) }),
    }) }));
  });

  it('keeps the cached slugs when the lookup fails', async () => {
    vi.mocked(lookupAtStoreByDomain).mockResolvedValueOnce({ found: false, data: null });
    scheduleAtStoreCategoryRefresh([{ ...domain, atstoreCategorySlugs: ['apps/bluesky/moderation'] }]);
    const callback = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await callback();
    expect(db.send).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({
      Key: { domain: domain.domain },
      UpdateExpression: 'SET #checkedAt = :checkedAt',
    }) }));
  });
});
