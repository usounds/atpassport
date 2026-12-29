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

  it('should sync oauthClientId metadata and treat policy URLs as read-only', async () => {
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
        category: 'tools',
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
        privacyPolicyUrl: 'https://example.com/privacy-from-oauth',
        termsOfServiceUrl: 'https://example.com/terms-from-oauth',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
        description: 'Hello World',
        category: 'tools',
        boardingUrl: 'https://example.com/callback',
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('should reject subdomain boardingUrl on file-verified domain', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'file',
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        boardingUrl: 'https://sub.example.com/callback',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ success: false, error: 'invalid_boarding_url' });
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
      },
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('should disable boarding gate and clear description/category when set to null/empty', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain,
      verifiedByDid: mockDid,
      status: 'approved',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      method: 'oauth',
      description: 'Old desc',
      category: 'tools',
      boardingUrl: 'https://example.com/callback',
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.update', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        isPublic: true,
        description: '',
        category: null,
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
        category: null,
        boardingUrl: null,
      },
      '2026-01-01T00:00:00.000Z',
    );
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
});
