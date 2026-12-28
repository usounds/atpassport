import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FEDCM_SESSION_COOKIE_NAME,
  FEDCM_SESSION_COOKIE_PATH,
  SESSION_COOKIE_NAME,
  clearFedCmSessionCookie,
  createFedCmSessionToken,
  createSessionToken,
  getFedCmSessionUuid,
  getSecretKey,
  getSessionUuid,
  refreshSession,
  setFedCmSessionCookie,
} from '../session';
import { cookies } from 'next/headers';
import { jwtVerify } from 'jose';

vi.mock('next/headers');
vi.mock('jose', () => {
  return {
    jwtVerify: vi.fn(),
    SignJWT: class {
      setProtectedHeader() { return this; }
      setIssuedAt() { return this; }
      setExpirationTime() { return this; }
      sign() { return Promise.resolve('mocked-token'); }
    }
  };
});

describe('Session Library', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null if no session cookie exists', async () => {
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue(null) } as any);
    const uuid = await getSessionUuid();
    expect(uuid).toBeNull();
  });

  it('should return uuid if valid session cookie exists', async () => {
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue({ value: 'valid-token' }) } as any);
    vi.mocked(jwtVerify).mockResolvedValue({ payload: { uuid: 'test-uuid' } } as any);
    
    const uuid = await getSessionUuid();
    expect(uuid).toBe('test-uuid');
  });

  it('should return null if session token is invalid', async () => {
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue({ value: 'invalid-token' }) } as any);
    vi.mocked(jwtVerify).mockRejectedValue(new Error('Invalid token'));
    
    const uuid = await getSessionUuid();
    expect(uuid).toBeNull();
  });

  it('should create a session token', async () => {
    const token = await createSessionToken('test-uuid');
    expect(token).toBe('mocked-token');
  });

  it('returns a UUID only for a purpose-bound FedCM session', async () => {
    vi.mocked(cookies).mockResolvedValue({
      get: vi.fn().mockReturnValue({ value: 'fedcm-token' }),
    } as any);
    vi.mocked(jwtVerify).mockResolvedValue({
      payload: { uuid: 'test-uuid', purpose: 'fedcm' },
    } as any);

    await expect(getFedCmSessionUuid()).resolves.toBe('test-uuid');

    vi.mocked(jwtVerify).mockResolvedValue({ payload: { uuid: 'test-uuid' } } as any);
    await expect(getFedCmSessionUuid()).resolves.toBeNull();
  });

  it('creates and sets a path-scoped cross-site FedCM cookie', async () => {
    const set = vi.fn();
    vi.mocked(cookies).mockResolvedValue({ set } as any);

    await expect(createFedCmSessionToken('test-uuid')).resolves.toBe('mocked-token');
    await setFedCmSessionCookie('test-uuid');

    expect(set).toHaveBeenCalledWith(
      FEDCM_SESSION_COOKIE_NAME,
      'mocked-token',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: FEDCM_SESSION_COOKIE_PATH,
      }),
    );
  });

  it('validates SESSION_SECRET in development and production', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('SESSION_SECRET', '');
      expect(() => getSecretKey()).toThrow('not set');

      vi.stubEnv('SESSION_SECRET', 'short');
      expect(() => getSecretKey()).toThrow('at least 32 characters');

      vi.stubEnv('NODE_ENV', 'development');
      expect(getSecretKey().length).toBeGreaterThanOrEqual(32);

      vi.stubEnv('SESSION_SECRET', '');
      expect(getSecretKey().length).toBeGreaterThanOrEqual(32);

      vi.stubEnv('SESSION_SECRET', 'a-very-secure-secret-key-at-least-32-chars');
      expect(new TextDecoder().decode(getSecretKey())).toBe('a-very-secure-secret-key-at-least-32-chars');
    } finally {
      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('handles missing/invalid FedCM session cookies, clears cookies, and refreshes sessions', async () => {
    const set = vi.fn();
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue(undefined), set } as any);
    await expect(getFedCmSessionUuid()).resolves.toBeNull();

    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue({ value: 'bad' }), set } as any);
    vi.mocked(jwtVerify).mockRejectedValueOnce(new Error('invalid'));
    await expect(getFedCmSessionUuid()).resolves.toBeNull();

    await clearFedCmSessionCookie();
    expect(set).toHaveBeenCalledWith(FEDCM_SESSION_COOKIE_NAME, '', expect.objectContaining({ maxAge: 0 }));

    // refreshSession without session
    set.mockClear();
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue(undefined), set } as any);
    await refreshSession();
    expect(set).not.toHaveBeenCalled();

    // refreshSession with valid session
    vi.mocked(cookies).mockResolvedValue({ get: vi.fn().mockReturnValue({ value: 'ok' }), set } as any);
    vi.mocked(jwtVerify).mockResolvedValueOnce({ payload: { uuid: 'uuid-1' } } as any);
    await refreshSession();
    expect(set).toHaveBeenCalledWith(SESSION_COOKIE_NAME, 'mocked-token', expect.any(Object));
    expect(set).toHaveBeenCalledWith(FEDCM_SESSION_COOKIE_NAME, 'mocked-token', expect.any(Object));
  });
});
