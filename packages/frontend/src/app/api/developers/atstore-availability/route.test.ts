import { describe, it, vi, expect } from 'vitest';
import { lookupAtStoreByDomain } from '@/lib/atstore';
import { POST } from './route';

vi.mock('@/lib/atstore', () => ({ lookupAtStoreByDomain: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ getClientIp: () => 'test', isRateLimited: () => false }));

function check(domain: string) {
  return POST(new Request('https://example.com/api/developers/atstore-availability', {
    method: 'POST', body: JSON.stringify({ domain, method: 'file' }),
  }));
}

describe('at-store availability before registration', () => {
  it('rejects invalid domains without a lookup', async () => {
    expect((await check('invalid name')).status).toBe(400);
    expect(lookupAtStoreByDomain).not.toHaveBeenCalled();
  });

  it('distinguishes missing listings from network errors and retries', async () => {
    vi.mocked(lookupAtStoreByDomain)
      .mockResolvedValueOnce({ found: false, data: null })
      .mockResolvedValueOnce({ found: false, data: null, unavailable: true })
      .mockResolvedValueOnce({ found: true, data: {
        name: 'App', description: null, fullDescription: null, iconUrl: null, localized: null, publishedByDeveloper: null, uri: null, categorySlugs: [], oauthClientId: null, externalUrl: 'https://app.example/',
      } });
    expect(await (await check('app.example')).json()).toEqual({ found: false, error: 'atstore_not_found' });
    expect((await check('app.example')).status).toBe(503);
    expect(await (await check('app.example')).json()).toMatchObject({ found: true });
    expect(lookupAtStoreByDomain).toHaveBeenCalledWith('app.example', 'file', false);
  });
});
