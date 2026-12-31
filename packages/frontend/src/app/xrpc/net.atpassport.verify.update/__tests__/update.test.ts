import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '../route';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import {
  DomainUpdateConflictError,
  getVerifiedDomainFromDb,
  updateVerifiedDomainInDb,
} from '@/lib/security';
import { resetRateLimit } from '@/lib/rate-limit';
import { fetchAndValidateOAuthClientMetadata } from '@/lib/oauth-client-metadata-fetch';

vi.mock('@/lib/verify-service-auth');
vi.mock('@/lib/security', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/security')>();
  return {
    ...actual,
    getVerifiedDomainFromDb: vi.fn(),
    updateVerifiedDomainInDb: vi.fn(),
  };
});
vi.mock('@/lib/oauth-client-metadata-fetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/oauth-client-metadata-fetch')>();
  return {
    ...actual,
    fetchAndValidateOAuthClientMetadata: vi.fn(),
  };
});

describe('XRPC: net.atpassport.verify.update', () => {
  const mockDid = 'did:plc:user123';
  const domain = 'example.com';
  const baseExisting = {
    domain,
    verifiedByDid: mockDid,
    status: 'approved' as const,
    verifiedAt: '2026-01-01T00:00:00.000Z',
    method: 'oauth' as const,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
    vi.mocked(updateVerifiedDomainInDb).mockResolvedValue({ domain, verifiedByDid: mockDid, status: 'approved', verifiedAt: '2026-12-29T00:00:00.000Z', method: 'oauth', isPublic: 'true' });
  });

  it('switches appInfoSources to manual without wiping cached external fields or manual values', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain, verifiedByDid: mockDid, status: 'approved', verifiedAt: 'v1',
      appInfoSources: ['atstore'], externalAppInfoCategorySlugs: ['tools'], externalAppInfoDescription: 'Current',
      atstorePublishedByDeveloper: true, tokimekiVerifiedByDeveloper: true,
    });
    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST', body: JSON.stringify({ domain, appInfoSources: ['manual'] }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(domain, mockDid, undefined, {
      appInfoSources: ['manual'],
    }, 'v1');
  });

  it('rejects empty appInfoSources or mixing manual with external sources', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain, verifiedByDid: mockDid, status: 'approved', verifiedAt: 'v1',
    });
    for (const bad of [[], ['manual', 'atstore']]) {
      const res = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST', body: JSON.stringify({ domain, appInfoSources: bad }),
      }));
      expect(res.status).toBe(400);
    }
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('should return 401 if unauthorized', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(null);
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true }),
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('should return 400 if domain missing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ isPublic: true }),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('should return 403 if domain not owned by DID', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: 'did:plc:OTHER',
      status: 'approved',
      verifiedAt: '2023-01-01',
    });
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true }),
    });
    const response = await POST(request);
    expect(response.status).toBe(403);
  });

  it('should return 400 if policy url is invalid', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2023-01-01',
    });
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true, privacyPolicyUrl: 'https://evil.com/privacy' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('invalid_policy_url');
  });

  it('should update partially with optimistic lock when valid', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2023-01-01T00:00:00.000Z',
      method: 'oauth',
    });
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://sub.example.com/terms',
      }),
    });
    const response = await POST(request);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      {
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://sub.example.com/terms',
      },
      '2023-01-01T00:00:00.000Z',
    );
  });

  it('should sync oauthClientId metadata and prefer an explicit manual policy override', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth-client-metadata.json',
        appName: 'Example App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/privacy-from-oauth',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        oauthClientId: 'https://example.com/oauth-client-metadata.json',
        privacyPolicyUrl: 'https://example.com/manual-override',
        description: 'Hello\u202E World',
        boardingUrl: 'https://example.com/callback',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      {
        oauthClientId: 'https://example.com/oauth-client-metadata.json',
        appName: 'Example App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/manual-override',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
        description: 'Hello World',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it.each(['file', 'dns'] as const)('allows subdomain boardingUrl on %s-verified domain', async (method) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method,
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        boardingUrl: 'https://sub.example.com/callback',
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://example.com/terms',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      {
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://example.com/terms',
        boardingUrl: 'https://sub.example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it.each(['file', 'dns'] as const)('rejects subdomain manual policy URLs on %s-verified domain', async (method) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method,
    });

    for (const field of ['privacyPolicyUrl', 'termsOfServiceUrl'] as const) {
      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST',
        body: JSON.stringify({
          domain,
          isPublic: true,
          [field]: 'https://sub.example.com/policy',
        }),
      }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ success: false, error: 'invalid_policy_url' });
    }
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it.each(['file', 'dns'] as const)('accepts subdomain oauthClientId for %s-verified domains', async (method) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method,
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://sub.example.com/oauth.json',
        appName: 'Subdomain App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://example.com/terms',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        oauthClientId: 'https://sub.example.com/oauth.json',
      }),
    }));

    expect(response.status).toBe(200);
    expect(fetchAndValidateOAuthClientMetadata).toHaveBeenCalledWith(
      'https://sub.example.com/oauth.json',
      'example.com',
      method,
    );
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      expect.objectContaining({
        oauthClientId: 'https://sub.example.com/oauth.json',
        appName: 'Subdomain App',
      }),
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('should clear oauthClientId-synced fields when empty string is passed', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
      oauthClientId: 'https://example.com/oauth.json',
      appName: 'Old Name',
      appUrl: 'https://example.com/',
      metadataSyncedAt: '2026-12-28T00:00:00.000Z',
      privacyPolicyUrl: 'https://example.com/old-privacy',
      termsOfServiceUrl: 'https://example.com/old-terms',
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        oauthClientId: '',
        privacyPolicyUrl: 'https://example.com/manual-privacy',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      {
        oauthClientId: null,
        appName: null,
        appUrl: null,
        metadataSyncedAt: null,
        privacyPolicyUrl: 'https://example.com/manual-privacy',
        termsOfServiceUrl: null,
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('should disable boarding gate and clear description when set to null/empty', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
      description: 'Old desc',
      boardingUrl: 'https://example.com/callback',
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        description: '',
        boardingUrl: null,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      true,
      {
        description: null,
        boardingUrl: null,
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('validates and normalizes categorySlugs while ignoring the removed category field', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    const saveRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        categorySlugs: ['apps/bluesky', 'apps/bluesky', 'protocol/pds'],
        category: 'social',
      }),
    }));
    expect(saveRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { categorySlugs: ['apps/bluesky', 'protocol/pds'] },
      '2026-01-01T00:00:00.000Z',
    );

    const clearRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, categorySlugs: null }),
    }));
    expect(clearRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { categorySlugs: [] },
      '2026-01-01T00:00:00.000Z',
    );

    const invalidRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, categorySlugs: ['Not A Slug'] }),
    }));
    expect(invalidRes.status).toBe(400);
    await expect(invalidRes.json()).resolves.toEqual({ success: false, error: 'invalid_category' });
  });

  it('should return 409 conflict when optimistic lock fails', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
    });
    vi.mocked(updateVerifiedDomainInDb).mockRejectedValueOnce(new DomainUpdateConflictError());

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true, description: 'Race' }),
    });

    const response = await POST(request);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ success: false, error: 'conflict' });
  });

  it('preserves both manual oauthClientId and cached external fields when removing at-store source', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
      appInfoSources: ['atstore', 'tokimeki'],
      oauthClientId: 'https://example.com/manual-oauth.json',
      atstoreOAuthClientId: 'https://example.com/oauth.json',
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, appInfoSources: ['tokimeki'] }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      { appInfoSources: ['tokimeki'] },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('sanitizes and saves manual appName, clears on null/empty, and allows descriptions up to 600 chars', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
    });

    const longDescription = 'a'.repeat(420);
    const saveRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        appName: '  My\u202E App Name  ',
        description: longDescription,
      }),
    }));
    expect(saveRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      {
        appName: 'My App Name',
        description: longDescription,
      },
      '2026-01-01T00:00:00.000Z',
    );

    const clearRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, appName: null }),
    }));
    expect(clearRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { appName: null },
      '2026-01-01T00:00:00.000Z',
    );

    const emptyRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, appName: '   ' }),
    }));
    expect(emptyRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { appName: null },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('requires both privacy policy and terms URLs when enabling boardingUrl', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    for (const policies of [{}, { privacyPolicyUrl: 'https://example.com/privacy' }]) {
      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST',
        body: JSON.stringify({ domain, boardingUrl: 'https://example.com/callback', ...policies }),
      }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ success: false, error: 'policy_required' });
    }
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('allows enabling boardingUrl when both manual policies are provided', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        boardingUrl: 'https://example.com/callback',
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://example.com/terms',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        privacyPolicyUrl: 'https://example.com/privacy',
        termsOfServiceUrl: 'https://example.com/terms',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('rejects updates to an existing boardingUrl domain without policies in the final state', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      boardingUrl: 'https://example.com/callback',
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, description: 'Still boarding' }),
    }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ success: false, error: 'policy_required' });
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('accepts manual policy URL fallback for fields missing from OAuth metadata', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: null,
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        privacyPolicyUrl: 'https://example.com/privacy-manual-fallback',
        boardingUrl: 'https://example.com/callback',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
        privacyPolicyUrl: 'https://example.com/privacy-manual-fallback',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('lets explicit manual policy URLs override both synced metadata values', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/privacy-from-oauth',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        privacyPolicyUrl: 'https://example.com/policy-manual',
        termsOfServiceUrl: 'https://example.com/terms-manual',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      expect.objectContaining({
        privacyPolicyUrl: 'https://example.com/policy-manual',
        termsOfServiceUrl: 'https://example.com/terms-manual',
      }),
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('accepts manual policies for both fields when OAuth metadata has neither', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: null,
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        privacyPolicyUrl: 'https://example.com/privacy-manual',
        termsOfServiceUrl: 'https://example.com/terms-manual',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      expect.objectContaining({
        privacyPolicyUrl: 'https://example.com/privacy-manual',
        termsOfServiceUrl: 'https://example.com/terms-manual',
      }),
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('returns invalid_policy_url before policy_required when a manual fallback URL is invalid', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: null,
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        boardingUrl: 'https://example.com/callback',
        privacyPolicyUrl: 'https://evil.com/privacy',
      }),
    }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ success: false, error: 'invalid_policy_url' });
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('does not inherit the previous OAuth client policy URLs when the client changes', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/old-oauth.json',
      privacyPolicyUrl: 'https://example.com/old-privacy',
      termsOfServiceUrl: 'https://example.com/old-terms',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/new-oauth.json',
        appName: 'New App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/new-privacy',
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, oauthClientId: 'https://example.com/new-oauth.json' }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/new-oauth.json',
        appName: 'New App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
        privacyPolicyUrl: 'https://example.com/new-privacy',
        termsOfServiceUrl: null,
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('uses metadata values as the base when changing clients and lets explicit manual policies win', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/old-oauth.json',
      privacyPolicyUrl: 'https://example.com/old-privacy',
      termsOfServiceUrl: 'https://example.com/old-terms',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/new-oauth.json',
        appName: 'New App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/new-privacy',
        termsOfServiceUrl: 'https://example.com/new-terms',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/new-oauth.json',
        termsOfServiceUrl: 'https://example.com/manual-terms',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      expect.objectContaining({
        privacyPolicyUrl: 'https://example.com/new-privacy',
        termsOfServiceUrl: 'https://example.com/manual-terms',
      }),
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('preserves existing manual policy URLs as fallback when adding a first OAuth client without metadata policies', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      privacyPolicyUrl: 'https://example.com/manual-privacy',
      termsOfServiceUrl: 'https://example.com/manual-terms',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: null,
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        boardingUrl: 'https://example.com/callback',
      }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: null,
        appUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('preserves stored policy URLs when re-syncing the same OAuth client lacks them', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
      privacyPolicyUrl: 'https://example.com/privacy',
      termsOfServiceUrl: 'https://example.com/terms',
      boardingUrl: 'https://example.com/callback',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, syncMetadata: true }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('clears the old OAuth client policy URLs when oauthClientId is cleared', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
      privacyPolicyUrl: 'https://example.com/old-privacy',
      termsOfServiceUrl: 'https://example.com/old-terms',
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, oauthClientId: '' }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: null,
        appName: null,
        appUrl: null,
        metadataSyncedAt: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('allows editing saved OAuth-managed policy URLs without a fresh sync', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
      privacyPolicyUrl: 'https://example.com/privacy-from-oauth',
      termsOfServiceUrl: 'https://example.com/terms-from-oauth',
    });

    const overrideRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, privacyPolicyUrl: 'https://example.com/manual-override' }),
    }));
    expect(overrideRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { privacyPolicyUrl: 'https://example.com/manual-override' },
      '2026-01-01T00:00:00.000Z',
    );

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
    });
    const fallbackRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, privacyPolicyUrl: 'https://example.com/manual-fallback' }),
    }));
    expect(fallbackRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      { privacyPolicyUrl: 'https://example.com/manual-fallback' },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('uses AT Store-managed OAuth policies and manual fallbacks for boarding validation', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      appInfoSources: ['atstore'],
      atstoreOAuthClientId: 'https://example.com/atstore-oauth.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://example.com/atstore-privacy',
      atstoreTermsOfServiceUrl: 'https://example.com/atstore-terms',
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, boardingUrl: 'https://example.com/callback' }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      { boardingUrl: 'https://example.com/callback' },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('requires both effective policies for AT Store-managed OAuth and supports manual fallback', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      appInfoSources: ['atstore'],
      atstoreOAuthClientId: 'https://example.com/atstore-oauth.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://example.com/atstore-privacy',
      atstoreTermsOfServiceUrl: null,
    });

    const missingRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, boardingUrl: 'https://example.com/callback' }),
    }));
    expect(missingRes.status).toBe(400);
    await expect(missingRes.json()).resolves.toEqual({ success: false, error: 'policy_required' });
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();

    const fallbackRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        boardingUrl: 'https://example.com/callback',
        termsOfServiceUrl: 'https://example.com/manual-terms',
      }),
    }));
    expect(fallbackRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        termsOfServiceUrl: 'https://example.com/manual-terms',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('validates boarding policies after removing the AT Store source unless boarding is disabled', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    const atStoreDomain = {
      ...baseExisting,
      appInfoSources: ['atstore'] as ('atstore' | 'manual' | 'tokimeki')[],
      atstoreOAuthClientId: 'https://example.com/atstore-oauth.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://example.com/atstore-privacy',
      atstoreTermsOfServiceUrl: 'https://example.com/atstore-terms',
      boardingUrl: 'https://example.com/callback',
    };
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(atStoreDomain);

    const rejected = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, appInfoSources: ['manual'] }),
    }));
    expect(rejected.status).toBe(400);
    await expect(rejected.json()).resolves.toEqual({ success: false, error: 'policy_required' });
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();

    const disabled = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, appInfoSources: ['manual'], boardingUrl: null }),
    }));
    expect(disabled.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      { appInfoSources: ['manual'], boardingUrl: null },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('accepts syncMetadata with explicit policy overrides and fills omitted fields from metadata', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: 'https://example.com/privacy-from-oauth',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const privacyOverrideRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        syncMetadata: true,
        privacyPolicyUrl: 'https://example.com/manual-privacy',
      }),
    }));
    expect(privacyOverrideRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
        privacyPolicyUrl: 'https://example.com/manual-privacy',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
      },
      '2026-01-01T00:00:00.000Z',
    );

    const bothOverrideRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        syncMetadata: true,
        privacyPolicyUrl: 'https://example.com/manual-privacy',
        termsOfServiceUrl: 'https://example.com/manual-terms',
      }),
    }));
    expect(bothOverrideRes.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenLastCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
        privacyPolicyUrl: 'https://example.com/manual-privacy',
        termsOfServiceUrl: 'https://example.com/manual-terms',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('returns OAuth metadata preview for dryRun using the DB verification method without writing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      method: 'file',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/client.json',
        appName: 'Example App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: null,
        termsOfServiceUrl: 'https://example.com/terms',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/client.json',
        dryRun: true,
        expectedOAuthClientId: 'https://example.com/different.json',
        boardingUrl: 'https://example.com/callback',
        method: 'oauth',
      }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      oauthMetadata: {
        oauthClientId: 'https://example.com/client.json',
        appName: 'Example App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: null,
        termsOfServiceUrl: 'https://example.com/terms',
      },
    });
    expect(fetchAndValidateOAuthClientMetadata).toHaveBeenCalledWith(
      'https://example.com/client.json',
      'example.com',
      'file',
    );
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('returns 400 for dryRun OAuth metadata failures without writing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    for (const error of ['invalid_oauth_client_id', 'oauth_metadata_fetch_failed', 'oauth_metadata_invalid'] as const) {
      vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({
        ok: false,
        error,
        message: error,
      });
      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST',
        body: JSON.stringify({
          domain,
          oauthClientId: 'https://example.com/client.json',
          dryRun: true,
        }),
      }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ success: false, error });
    }
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('rejects dryRun without oauthClientId and keeps auth/ownership checks before dryRun', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    const missingClient = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, dryRun: true }),
    }));
    expect(missingClient.status).toBe(400);
    await expect(missingClient.json()).resolves.toEqual({ success: false, error: 'invalid_request' });
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      ...baseExisting,
      verifiedByDid: 'did:plc:OTHER',
    });
    const notOwner = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, oauthClientId: 'https://example.com/client.json', dryRun: true }),
    }));
    expect(notOwner.status).toBe(403);
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();

    vi.mocked(verifyServiceAuth).mockResolvedValueOnce(null);
    const unauthorized = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, oauthClientId: 'https://example.com/client.json', dryRun: true }),
    }));
    expect(unauthorized.status).toBe(401);
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('runs the normal update path when dryRun is false or omitted', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({ domain, dryRun: false, description: 'Normal update' }),
    }));
    expect(response.status).toBe(200);
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      { description: 'Normal update' },
      '2026-01-01T00:00:00.000Z',
    );
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
  });

  it('rejects non-boolean dryRun values without fetching or writing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);

    for (const dryRun of ['true', 1, null, {}]) {
      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST',
        body: JSON.stringify({
          domain,
          oauthClientId: 'https://example.com/client.json',
          dryRun,
        }),
      }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ success: false, error: 'invalid_request' });
    }
    expect(getVerifiedDomainFromDb).not.toHaveBeenCalled();
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('requires expectedOAuthClientId to match the stored OAuth client before syncing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      ...baseExisting,
      oauthClientId: 'https://example.com/oauth.json',
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    const matchingRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        syncMetadata: true,
        expectedOAuthClientId: 'https://example.com/oauth.json',
      }),
    }));
    expect(matchingRes.status).toBe(200);
    expect(fetchAndValidateOAuthClientMetadata).toHaveBeenCalledWith(
      'https://example.com/oauth.json',
      'example.com',
      'oauth',
    );
    expect(updateVerifiedDomainInDb).toHaveBeenCalledWith(
      domain,
      mockDid,
      undefined,
      {
        oauthClientId: 'https://example.com/oauth.json',
        appName: 'OAuth App',
        appUrl: 'https://example.com/',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
      '2026-01-01T00:00:00.000Z',
    );

    vi.mocked(fetchAndValidateOAuthClientMetadata).mockClear();
    vi.mocked(updateVerifiedDomainInDb).mockClear();
    const conflictRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        syncMetadata: true,
        expectedOAuthClientId: 'https://example.com/other.json',
      }),
    }));
    expect(conflictRes.status).toBe(409);
    await expect(conflictRes.json()).resolves.toEqual({ success: false, error: 'conflict' });
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(baseExisting);
    const missingExistingRes = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/oauth.json',
        expectedOAuthClientId: 'https://example.com/oauth.json',
      }),
    }));
    expect(missingExistingRes.status).toBe(409);
    await expect(missingExistingRes.json()).resolves.toEqual({ success: false, error: 'conflict' });
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });

  it('rejects invalid or empty expectedOAuthClientId without fetching or writing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);

    for (const expectedOAuthClientId of [123, '', '   ', null, {}]) {
      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
        method: 'POST',
        body: JSON.stringify({
          domain,
          syncMetadata: true,
          expectedOAuthClientId,
        }),
      }));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ success: false, error: 'invalid_request' });
    }

    const dryRunInvalidExpected = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        oauthClientId: 'https://example.com/client.json',
        dryRun: true,
        expectedOAuthClientId: '',
      }),
    }));
    expect(dryRunInvalidExpected.status).toBe(400);
    await expect(dryRunInvalidExpected.json()).resolves.toEqual({ success: false, error: 'invalid_request' });
    expect(getVerifiedDomainFromDb).not.toHaveBeenCalled();
    expect(fetchAndValidateOAuthClientMetadata).not.toHaveBeenCalled();
    expect(updateVerifiedDomainInDb).not.toHaveBeenCalled();
  });
});
