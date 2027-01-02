vi.mock('@/lib/atstore-availability', () => ({ checkAppInfoSource: vi.fn().mockResolvedValue({ error: null, hasOAuth: false }) }));
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '../route';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import { getVerifiedDomainFromDb, verifyDomainInDb, type VerifiedDomain } from '@/lib/security';
import { refreshProfile } from '@/lib/atstore-profile';
import { resolveIdentity } from '@/lib/atproto-server';
import { resetRateLimit } from '@/lib/rate-limit';
import { verifyDnsTxt } from '@/lib/verification-dns';
import { fetchVerificationFile } from '@/lib/verification-fetch';

vi.mock('@/lib/verify-service-auth');
vi.mock('@/lib/security');
vi.mock('@/lib/atstore-profile', () => ({ refreshProfile: vi.fn() }));
vi.mock('@/lib/atproto-server');
vi.mock('@/lib/verification-fetch');
vi.mock('@/lib/verification-dns');

describe('XRPC: net.atpassport.verify.submit', () => {
  const mockDid = 'did:plc:user123';
  const defaultRecord: VerifiedDomain = {
    domain: 'user.test',
    verifiedByDid: mockDid,
    status: 'approved',
    verifiedAt: '2026-01-01T00:00:00.000Z',
    method: 'oauth',
    appInfoSources: ['atstore'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
    vi.mocked(refreshProfile).mockResolvedValue(defaultRecord);
    vi.mocked(fetchVerificationFile).mockResolvedValue({
      ok: false,
      error: 'connection_failed',
      message: 'Connection failed.',
    });
  });

  it.each(['user.test', 'preview.user.test'])('should verify %s via OAuth', async (domain) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: mockDid,
      handle: 'user.test',
      pdsUrl: 'https://pds.com'
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true, appInfoSources: ['atstore', 'tokimeki'] }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(data.success).toBe(true);
    expect(verifyDomainInDb).toHaveBeenCalledWith(domain, mockDid, true, 'oauth', { appInfoSources: ['atstore', 'tokimeki'] });
  });

  it('stores manual app information with the verified host', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com' });
    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST', body: JSON.stringify({ domain: 'user.test', isPublic: true, appName: 'My App', description: 'App description' }),
    }));
    expect(response.status).toBe(200);
    expect(verifyDomainInDb).toHaveBeenCalledExactlyOnceWith('user.test', mockDid, true, 'oauth', {
      appInfoSources: ['manual'], appName: 'My App', description: 'App description',
    });
  });

  it.each([
    ['https://preview.user.test/callback', 200],
    ['https://unrelated.test/callback', 400],
    ['https://user.test/callback?iss=bad', 400],
    ['http://user.test/callback', 400],
    ['', 400],
  ])('validates optional direct sign-in URL %s', async (boardingUrl, status) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com',
    });
    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST', body: JSON.stringify({ domain: 'user.test', isPublic: true, boardingUrl }),
    }));
    expect(response.status).toBe(status);
    if (status === 200) {
      expect(verifyDomainInDb).toHaveBeenCalledExactlyOnceWith('user.test', mockDid, true, 'oauth', {
        appInfoSources: ['manual'], boardingUrl,
      });
    } else {
      expect(await response.json()).toMatchObject({ error: 'invalid_boarding_url' });
      expect(verifyDomainInDb).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['file', 'file-domain.com'],
    ['dns', 'dns.example'],
  ] as const)('accepts subdomain boardingUrl for %s verification', async (method, domain) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    const boardingUrl = `https://api.${domain}/callback`;
    if (method === 'dns') {
      vi.mocked(verifyDnsTxt).mockResolvedValueOnce('verified');
    } else {
      vi.mocked(fetchVerificationFile).mockResolvedValueOnce({
        ok: true,
        content: `atpassport-verification: ${mockDid}`,
      });
    }

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain, method, isPublic: true, boardingUrl }),
    }));

    expect(response.status).toBe(200);
    expect(verifyDomainInDb).toHaveBeenCalledExactlyOnceWith(domain, mockDid, true, method, {
      appInfoSources: ['manual'], boardingUrl,
    });
  });

  it.each([
    ['file', 'file-domain.com'],
    ['dns', 'dns.example'],
  ] as const)('rejects suffix-confused boardingUrl for %s verification', async (method, domain) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({
        domain,
        method,
        isPublic: true,
        boardingUrl: `https://evil${domain}/callback`,
      }),
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: 'invalid_boarding_url' });
    expect(verifyDomainInDb).not.toHaveBeenCalled();
  });

  it.each(['verified', 'verification_mismatch', 'dns_failed'] as const)('handles DNS verification result %s', async (result) => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(verifyDnsTxt).mockResolvedValueOnce(result);
    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST', body: JSON.stringify({ domain: 'dns.example', method: 'dns', isPublic: true,
        boardingUrl: 'https://dns.example/callback' }),
    }));
    expect(verifyDnsTxt).toHaveBeenCalledExactlyOnceWith('dns.example', mockDid);
    expect(fetchVerificationFile).not.toHaveBeenCalled();
    if (result === 'verified') {
      expect(response.status).toBe(200);
      expect(verifyDomainInDb).toHaveBeenCalledExactlyOnceWith('dns.example', mockDid, true, 'dns', {
        appInfoSources: ['manual'], boardingUrl: 'https://dns.example/callback',
      });
    } else {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: result });
      expect(verifyDomainInDb).not.toHaveBeenCalled();
    }
  });

  it('should fail if domain is missing', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ isPublic: true }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toBe('invalid_request');
    expect(data.message).toContain('Domain is required');
  });

  it('should verify domain via File (domain in body)', async () => {
    const domain = 'custom-domain.com';
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: mockDid,
      handle: 'user.test',
      pdsUrl: 'https://pds.com'
    });

    vi.mocked(fetchVerificationFile).mockResolvedValue({
      ok: true,
      content: `atpassport-verification: ${mockDid}`,
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain, isPublic: true }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(data.success).toBe(true);
    expect(verifyDomainInDb).toHaveBeenCalledWith(domain, mockDid, true, 'file', { appInfoSources: ['manual'] });
    expect(fetchVerificationFile).toHaveBeenCalledWith(domain, 'https');
  });

  it('should fail if file content does not match', async () => {
    const domain = 'wrong-domain.com';
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);

    vi.mocked(fetchVerificationFile).mockResolvedValue({
      ok: true,
      content: `atpassport-verification: did:plc:WRONG`,
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(data.success).toBe(false);
    expect(data.error).toBe('verification_mismatch');
    expect(verifyDomainInDb).not.toHaveBeenCalled();
  });

  it('should return 401 if unauthorized', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(null);

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(401);
    expect(data.error).toBe('unauthorized');
  });

  it('should fail if domain format is invalid', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'invalid' }),
    });
    const response = await POST(request);
    const data = await response.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('invalid_request');
    expect(data.message).toContain('Invalid domain format');
  });

  it('should fail if fetch throws error', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(fetchVerificationFile).mockResolvedValue({
      ok: false,
      error: 'connection_failed',
      message: 'Network Error',
    });
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'fail.com' }),
    });
    const response = await POST(request);
    const data = await response.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('connection_failed');
  });

  it('should fail if domain is localhost or IP address', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    
    const testCases = ['localhost', '127.0.0.1', '192.168.1.1', '8.8.8.8', '::1', '2001:db8::1'];
    
    for (const domain of testCases) {
      resetRateLimit(); // Reset rate limit for each test case in the loop
      const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
        method: 'POST',
        body: JSON.stringify({ domain }),
      });
      const response = await POST(request);
      const data = await response.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe('invalid_request');
      expect(response.status).toBe(400);
    }
  });

  it('should trigger rate limiting after multiple requests', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    
    // Perform 5 requests (the limit)
    for (let i = 0; i < 5; i++) {
      const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
        method: 'POST',
        body: JSON.stringify({ isPublic: true }),
      });
      const response = await POST(request);
      expect(response.status).not.toBe(429);
    }

    // The 6th request should be rate limited
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ isPublic: true }),
    });
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(429);
    expect(data.error).toBe('rate_limited');
    expect(data.message).toContain('Too many requests');
  });

  it('should fail if identity not found for OAuth', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue(null);
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'user.test' }),
    });
    const response = await POST(request);
    const data = await response.json();
    // In this case, since resolution fails, it proceeds to Case B (File)
    // but fetch is not mocked for this case, or it should fail domain resolution.
    // Actually, looking at route.ts:
    // identity is null, so it continues to Case B
    // Case B for 'user.test' will try to fetch 'https://user.test/.well-known/atpassport'
    expect(data.success).toBe(false);
  });

  it('should fail if fetch response is not ok', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(fetchVerificationFile).mockResolvedValue({
      ok: false,
      error: 'unreachable_url',
      message: 'Verification file returned HTTP 404.',
    });

    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'notfound.com' }),
    });

    const response = await POST(request);
    const data = await response.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('unreachable_url');
  });

  it('should return 500 if an unexpected error occurs', async () => {
    vi.mocked(verifyServiceAuth).mockRejectedValue(new Error('Fatal Server Error'));
    const request = new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    expect(response.status).toBe(500);
  });

  it('refreshes external app info after OAuth registration with atstore', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com' });
    const record: VerifiedDomain = { ...defaultRecord, appInfoSources: ['atstore'] };
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(record);
    vi.mocked(refreshProfile).mockResolvedValue(record);

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'user.test', isPublic: true, appInfoSources: ['atstore'] }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(verifyDomainInDb).toHaveBeenCalledWith('user.test', mockDid, true, 'oauth', { appInfoSources: ['atstore'] });
    expect(getVerifiedDomainFromDb).toHaveBeenCalledExactlyOnceWith('user.test', true);
    expect(refreshProfile).toHaveBeenCalledExactlyOnceWith(record);
    expect(vi.mocked(verifyDomainInDb).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(getVerifiedDomainFromDb).mock.invocationCallOrder[0],
    );
    expect(vi.mocked(getVerifiedDomainFromDb).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(refreshProfile).mock.invocationCallOrder[0],
    );
  });

  it('does not fetch or refresh external app info for manual-only registrations', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com' });

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'user.test', isPublic: true }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(verifyDomainInDb).toHaveBeenCalledWith('user.test', mockDid, true, 'oauth', { appInfoSources: ['manual'] });
    expect(getVerifiedDomainFromDb).not.toHaveBeenCalled();
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('still succeeds when refreshing external app info rejects', async () => {
    vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
    vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com' });
    const record: VerifiedDomain = { ...defaultRecord, appInfoSources: ['atstore'] };
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(record);
    vi.mocked(refreshProfile).mockRejectedValueOnce(new Error('refresh failed'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
      method: 'POST',
      body: JSON.stringify({ domain: 'user.test', isPublic: true, appInfoSources: ['atstore'] }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(refreshProfile).toHaveBeenCalledWith(record);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it.each(['dns', 'oauth', 'file'] as const)(
    'refreshes external app info after %s registration with external sources',
    async (method) => {
      vi.mocked(verifyServiceAuth).mockResolvedValue(mockDid);
      const domain = method === 'dns' ? 'dns.example' : method === 'oauth' ? 'user.test' : 'file-domain.com';
      const record: VerifiedDomain = {
        ...defaultRecord,
        domain,
        method,
        appInfoSources: ['atstore'],
      };
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(record);
      vi.mocked(refreshProfile).mockResolvedValue(record);

      if (method === 'dns') {
        vi.mocked(verifyDnsTxt).mockResolvedValueOnce('verified');
      } else if (method === 'oauth') {
        vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'user.test', pdsUrl: 'https://pds.com' });
      } else {
        vi.mocked(fetchVerificationFile).mockResolvedValue({
          ok: true,
          content: `atpassport-verification: ${mockDid}`,
        });
      }

      const response = await POST(new Request('https://example.com/xrpc/net.atpassport.verify.submit', {
        method: 'POST',
        body: JSON.stringify({ domain, method, isPublic: true, appInfoSources: ['atstore'] }),
      }));
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ success: true });
      expect(verifyDomainInDb).toHaveBeenCalledWith(domain, mockDid, true, method, { appInfoSources: ['atstore'] });
      expect(getVerifiedDomainFromDb).toHaveBeenCalledExactlyOnceWith(domain, true);
      expect(refreshProfile).toHaveBeenCalledExactlyOnceWith(record);
    },
  );
});
