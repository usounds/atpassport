import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('injected FedCM polyfill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.stubGlobal('defineUnlistedScript', (cfg: { main: () => void }) => cfg);
    delete (window as unknown as Record<string, unknown>).IdentityCredential;
    Object.defineProperty(navigator, 'credentials', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });

  it('installs polyfill, delegates unknown providers, and bridges AtPassport requests', async () => {
    const allowsFeature = vi.fn(() => false);
    Object.defineProperty(document, 'permissionsPolicy', {
      value: { allowsFeature },
      configurable: true,
    });

    const mod = await import('../injected');
    (mod.default as unknown as { main: () => void }).main();

    expect('IdentityCredential' in window).toBe(true);
    expect((document as unknown as { permissionsPolicy: { allowsFeature: (f: string) => boolean } }).permissionsPolicy.allowsFeature('identity-credentials-get')).toBe(true);
    expect((document as unknown as { permissionsPolicy: { allowsFeature: (f: string) => boolean } }).permissionsPolicy.allowsFeature('camera')).toBe(false);

    // Non-AtPassport provider rejects with NotSupportedError when no originalGet exists
    await expect(
      navigator.credentials.get({
        identity: { providers: [{ configURL: 'https://other.example/fedcm.json' }] },
      } as unknown as CredentialRequestOptions),
    ).rejects.toThrow('not supported');

    // AtPassport provider dispatches request and resolves on response
    const onRequest = vi.fn((e: Event) => {
      const detail = (e as CustomEvent).detail;
      window.dispatchEvent(
        new CustomEvent('atpassport-fedcm-response', {
          detail: { requestId: detail.requestId, token: 'tok-1' },
        }),
      );
    });
    window.addEventListener('atpassport-fedcm-request', onRequest);

    const cred = await navigator.credentials.get({
      identity: { providers: [{ configURL: 'https://atpassport.net/fedcm/config.json' }] },
    } as unknown as CredentialRequestOptions);
    expect(cred).toEqual({ token: 'tok-1', type: 'identity' });

    window.removeEventListener('atpassport-fedcm-request', onRequest);

    // Error response rejects with DOMException
    const onErrRequest = vi.fn((e: Event) => {
      const detail = (e as CustomEvent).detail;
      window.dispatchEvent(
        new CustomEvent('atpassport-fedcm-response', {
          detail: { requestId: detail.requestId, error: { name: 'AbortError', message: 'User dismissed' } },
        }),
      );
    });
    window.addEventListener('atpassport-fedcm-request', onErrRequest);
    await expect(
      navigator.credentials.get({
        identity: { providers: [{ configURL: 'https://atpassport.net/fedcm/config.json' }] },
      } as unknown as CredentialRequestOptions),
    ).rejects.toThrow('User dismissed');
    window.removeEventListener('atpassport-fedcm-request', onErrRequest);
  });
});
