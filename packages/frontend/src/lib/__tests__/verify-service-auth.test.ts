import { describe, it, expect, vi, beforeEach } from 'vitest';
import { verifyServiceAuth } from '../verify-service-auth';
import { getAtprotoVerificationMaterial } from '@atcute/identity';
import { getPublicKeyFromDidController, verifySig } from '@atcute/crypto';
import { resolveDidDocument } from '../atproto-server';

vi.mock('@atcute/identity', () => ({
  getAtprotoVerificationMaterial: vi.fn(),
}));

vi.mock('@atcute/crypto', () => ({
  getPublicKeyFromDidController: vi.fn(),
  verifySig: vi.fn(),
}));

vi.mock('../atproto-server', () => ({
  resolveIdentity: vi.fn(),
  resolveDidDocument: vi.fn(),
}));

function makeToken(
  header: unknown,
  payload: unknown,
  sig = 'c2lnbmF0dXJl',
): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
  return `${encode(header)}.${encode(payload)}.${sig}`;
}

describe('verifyServiceAuth', () => {
  const mockDid = 'did:plc:user123';
  const mockHost = 'atpassport.net';
  const mockLxm = 'net.atpassport.verify.submit';
  const validHeader = { alg: 'ES256K', typ: 'JWT' };
  const validPayload = (overrides: Record<string, unknown> = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return {
      iss: mockDid,
      aud: `did:web:${mockHost}`,
      lxm: mockLxm,
      iat: now,
      exp: now + 120,
      ...overrides,
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return DID when valid token and signature are provided', async () => {
    const token = makeToken(validHeader, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
    vi.mocked(getAtprotoVerificationMaterial).mockReturnValue({ type: 'type', publicKeyMultibase: 'key' });
    vi.mocked(getPublicKeyFromDidController).mockReturnValue({ jwtAlg: 'ES256K' } as any);
    vi.mocked(verifySig).mockResolvedValue(true);

    const result = await verifyServiceAuth(request, mockLxm);
    expect(result).toBe(mockDid);
    expect(resolveDidDocument).toHaveBeenCalledWith(mockDid);
    expect(verifySig).toHaveBeenCalled();
  });

  it('should return null if signature is invalid', async () => {
    const token = makeToken(validHeader, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
    vi.mocked(getAtprotoVerificationMaterial).mockReturnValue({ type: 'type', publicKeyMultibase: 'key' });
    vi.mocked(getPublicKeyFromDidController).mockReturnValue({ jwtAlg: 'ES256K' } as any);
    vi.mocked(verifySig).mockResolvedValue(false);

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if algorithm mismatch', async () => {
    const token = makeToken({ alg: 'ES256', typ: 'JWT' }, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
    vi.mocked(getAtprotoVerificationMaterial).mockReturnValue({ type: 'type', publicKeyMultibase: 'key' });
    vi.mocked(getPublicKeyFromDidController).mockReturnValue({ jwtAlg: 'ES256K' } as any);

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it.each(['none', 'HS256'])('should reject unsupported alg=%s before DID resolution', async (alg) => {
    const token = makeToken({ alg, typ: 'JWT' }, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
    expect(resolveDidDocument).not.toHaveBeenCalled();
  });

  it('should reject malformed base64url, invalid JSON, or non-object header/payload', async () => {
    const malformedTokens = [
      'A.e30.c2ln',
      'invalid!header.e30.c2ln',
      `${Buffer.from('not-json').toString('base64url')}.${Buffer.from('{}').toString('base64url')}.c2ln`,
      `${Buffer.from('[]').toString('base64url')}.${Buffer.from('{}').toString('base64url')}.c2ln`,
      `${Buffer.from(JSON.stringify(validHeader)).toString('base64url')}.${Buffer.from('"str"').toString('base64url')}.c2ln`,
      `${Buffer.from(JSON.stringify(validHeader)).toString('base64url')}.${Buffer.from(JSON.stringify(validPayload())).toString('base64url')}.`,
    ];

    for (const token of malformedTokens) {
      const request = new Request('https://example.com', {
        headers: {
          authorization: `Bearer ${token}`,
          host: mockHost,
        },
      });
      const result = await verifyServiceAuth(request);
      expect(result).toBe(null);
    }
    expect(resolveDidDocument).not.toHaveBeenCalled();
  });

  it('should return null if authorization header is missing', async () => {
    const request = new Request('https://example.com');
    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if token is expired', async () => {
    const token = makeToken(validHeader, validPayload({ exp: Math.floor(Date.now() / 1000) - 3600 }));
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if expiration is missing', async () => {
    const { exp: _exp, ...payload } = validPayload();
    const token = makeToken(validHeader, payload);
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if issued-at is missing', async () => {
    const { iat: _iat, ...payload } = validPayload();
    const token = makeToken(validHeader, payload);
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if token lifetime is too long', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = makeToken(validHeader, validPayload({ iat: now, exp: now + 3600 }));
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if service auth method does not match', async () => {
    const token = makeToken(validHeader, validPayload({ lxm: 'net.atpassport.verify.list' }));
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request, mockLxm);
    expect(result).toBe(null);
  });

  it('should return null if DID document cannot be resolved', async () => {
    const token = makeToken(validHeader, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockResolvedValue(null);

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if audience mismatch', async () => {
    const token = makeToken(validHeader, validPayload({ aud: 'did:web:evil-host.net' }));
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should verify with allowed secondary audiences', async () => {
    const allowedHosts = ['atpassport.net', 'dev.atpassport.net'];

    for (const host of allowedHosts) {
      const token = makeToken(validHeader, validPayload({ aud: `did:web:${host}` }));
      const request = new Request('https://example.com', {
        headers: {
          authorization: `Bearer ${token}`,
          host: 'another-host.net',
        },
      });

      vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
      vi.mocked(getAtprotoVerificationMaterial).mockReturnValue({ type: 'type', publicKeyMultibase: 'key' });
      vi.mocked(getPublicKeyFromDidController).mockReturnValue({ jwtAlg: 'ES256K' } as any);
      vi.mocked(verifySig).mockResolvedValue(true);

      const result = await verifyServiceAuth(request);
      expect(result).toBe(mockDid);
    }
  });

  it('should return null if JWT format is invalid', async () => {
    const request = new Request('https://example.com', {
      headers: {
        authorization: 'Bearer invalid-token-no-dots',
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if verification material is missing', async () => {
    const token = makeToken(validHeader, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
    vi.mocked(getAtprotoVerificationMaterial).mockReturnValue(undefined);

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if issuer is not a string or not a DID', async () => {
    const token = makeToken(validHeader, validPayload({ iss: 'not-a-did' }));
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });

  it('should return null if an error occurs during processing', async () => {
    const token = makeToken(validHeader, validPayload());
    const request = new Request('https://example.com', {
      headers: {
        authorization: `Bearer ${token}`,
        host: mockHost,
      },
    });

    vi.mocked(resolveDidDocument).mockRejectedValue(new Error('Unexpected error'));

    const result = await verifyServiceAuth(request);
    expect(result).toBe(null);
  });
});
