import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '../route';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import { refreshProfile } from '@/lib/atstore-profile';
import { getVerifiedDomainFromDb, getVerifiedDomainsByDid } from '@/lib/security';

vi.mock('@/lib/verify-service-auth');
vi.mock('@/lib/security');
vi.mock('@/lib/atstore-profile', () => ({ isProfileStale: () => true, refreshProfile: vi.fn() }));

describe('XRPC: net.atpassport.verify.list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('only refreshes registered domains owned by the requesting DID', async () => {
    const domain = { domain: 'example.com', verifiedByDid: 'did:plc:owner', verifiedAt: 'now', status: 'approved' } as const;
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(domain);
    vi.mocked(verifyServiceAuth).mockResolvedValueOnce('did:plc:other').mockResolvedValueOnce('did:plc:owner');
    const request = new Request('http://localhost/?refreshDomain=example.com');
    expect((await GET(request)).status).toBe(404);
    expect(refreshProfile).not.toHaveBeenCalled();
    vi.mocked(refreshProfile).mockResolvedValueOnce({ ...domain, appName: 'Fresh' });
    expect(await (await GET(request)).json()).toMatchObject({ domains: [{ appName: 'Fresh' }] });
  });

  it('should return 401 if unauthorized', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(null);
    const request = new Request('http://localhost');
    const response = await GET(request);
    
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(expect.objectContaining({ error: 'Unauthorized' }));
  });

  it('should return list of domains if authorized', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue('did:plc:123');
    vi.mocked(getVerifiedDomainsByDid).mockResolvedValue([
      {
        domain: 'example.com',
        status: 'approved',
        verifiedAt: 'now',
        isPublic: 'true',
        method: 'oauth',
        verifiedByDid: 'did:plc:123',
        privacyPolicyUrl: 'https://example.com/legal/privacy',
        termsOfServiceUrl: 'https://example.com/legal/terms',
        oauthClientId: 'https://example.com/oauth-client-metadata.json',
        appName: 'Example App',
        appUrl: 'https://example.com/',
        description: 'Example description',
        category: 'tools',
        boardingUrl: 'https://example.com/callback',
        boardingMode: 'postmessage',
        metadataSyncedAt: '2026-12-29T00:00:00Z',
      }
    ]);

    const request = new Request('http://localhost');
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        success: true,
        domains: expect.arrayContaining([
          expect.objectContaining({
            domain: 'example.com',
            isPublic: true,
            privacyPolicyUrl: 'https://example.com/legal/privacy',
            termsOfServiceUrl: 'https://example.com/legal/terms',
            oauthClientId: 'https://example.com/oauth-client-metadata.json',
            appName: 'Example App',
            appUrl: 'https://example.com/',
            description: 'Example description',
            category: 'tools',
            boardingUrl: 'https://example.com/callback',
            boardingMode: 'postmessage',
            metadataSyncedAt: '2026-12-29T00:00:00Z',
          })
        ])
      })
    );
  });

  it('should return 500 if error occurs', async () => {
    vi.mocked(verifyServiceAuth).mockRejectedValue(new Error('Fatal'));
    const request = new Request('http://localhost');
    const response = await GET(request);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(expect.objectContaining({ error: 'Internal server error' }));
  });
});
