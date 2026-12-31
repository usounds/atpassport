import { describe, it, vi, expect, beforeEach } from 'vitest';
import { lookupAppInfoBySource } from '@/lib/atstore';
import { POST } from './route';

vi.mock('@/lib/atstore', () => ({ lookupAppInfoBySource: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ getClientIp: () => 'test', isRateLimited: () => false }));

function check(domain: string, source = 'atstore') {
  return POST(new Request('https://example.com/api/developers/atstore-availability', {
    method: 'POST', body: JSON.stringify({ domain, method: 'file', source }),
  }));
}

describe('app info source availability before registration', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects invalid domains or sources without a lookup', async () => {
    expect((await check('invalid name')).status).toBe(400);
    expect((await check('app.example', 'invalid')).status).toBe(400);
    expect(lookupAppInfoBySource).not.toHaveBeenCalled();
  });

  it('distinguishes missing listings from network errors and retries', async () => {
    vi.mocked(lookupAppInfoBySource)
      .mockResolvedValueOnce({ found: false, data: null })
      .mockResolvedValueOnce({ found: false, data: null, unavailable: true })
      .mockResolvedValueOnce({ found: true, data: {
        name: 'App', description: null, fullDescription: null, iconUrl: null, localized: null, publishedByDeveloper: null, uri: null, categorySlugs: [], appTags: [], oauthClientId: null, externalUrl: 'https://app.example/',
      } });
    expect(await (await check('app.example', 'tokimeki')).json()).toEqual({ found: false, error: 'app_info_not_found', hasOAuth: false });
    expect((await check('app.example', 'tokimeki')).status).toBe(503);
    expect(await (await check('app.example', 'tokimeki')).json()).toEqual({ found: true, error: null, hasOAuth: false });
    expect(lookupAppInfoBySource).toHaveBeenCalledWith('tokimeki', 'app.example', 'file', false);
  });

  it('reports hasOAuth when at-store provides an OAuth clientMetadataUrl', async () => {
    vi.mocked(lookupAppInfoBySource).mockResolvedValueOnce({
      found: true,
      data: {
        name: 'Skyblur',
        description: null,
        fullDescription: null,
        iconUrl: null,
        localized: null,
        publishedByDeveloper: true,
        uri: 'at://did:plc:dev/fyi.atstore.listing.detail/skyblur',
        categorySlugs: ['apps/bluesky/moderation'],
        appTags: ['moderation'],
        oauthClientId: 'https://skyblur.uk/client-metadata.json',
        externalUrl: 'https://skyblur.uk/',
      },
    });
    expect(await (await check('skyblur.uk', 'atstore')).json()).toEqual({
      found: true,
      error: null,
      hasOAuth: true,
    });
    expect(lookupAppInfoBySource).toHaveBeenCalledWith('atstore', 'skyblur.uk', 'file', true);
  });
});
