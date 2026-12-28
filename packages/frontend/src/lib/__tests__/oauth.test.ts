// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { initOAuth } from '../oauth';
import { configureOAuth } from '@atcute/oauth-browser-client';
import { resolveActorDid, resolveDidDoc } from '../actions';

vi.mock('@atcute/oauth-browser-client', () => ({
  configureOAuth: vi.fn(),
}));

vi.mock('@atcute/identity-resolver', () => ({
  LocalActorResolver: class {
    handleResolver: unknown;
    didDocumentResolver: unknown;
    constructor(opts: { handleResolver: unknown; didDocumentResolver: unknown }) {
      this.handleResolver = opts.handleResolver;
      this.didDocumentResolver = opts.didDocumentResolver;
    }
  },
}));

vi.mock('../actions', () => ({
  resolveActorDid: vi.fn(),
  resolveDidDoc: vi.fn(),
}));

describe('oauth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('configures OAuth once per redirect URI and resolves handles/DID docs through server actions', async () => {
    initOAuth('https://atpassport.net/cb1');
    initOAuth('https://atpassport.net/cb1');
    expect(configureOAuth).toHaveBeenCalledTimes(1);

    initOAuth('https://atpassport.net/cb2');
    expect(configureOAuth).toHaveBeenCalledTimes(2);

    const config = vi.mocked(configureOAuth).mock.calls[0][0] as any;
    expect(config.metadata.client_id).toContain('/oauth-client-metadata.json');

    vi.mocked(resolveActorDid).mockResolvedValueOnce({ did: 'did:plc:alice' });
    await expect(config.identityResolver.handleResolver.resolve('alice.bsky.social')).resolves.toBe('did:plc:alice');

    vi.mocked(resolveActorDid).mockResolvedValueOnce({ did: null });
    await expect(config.identityResolver.handleResolver.resolve('missing.test')).rejects.toThrow('Handle not found');

    vi.mocked(resolveDidDoc).mockResolvedValueOnce({ id: 'did:plc:alice' } as any);
    await expect(config.identityResolver.didDocumentResolver.resolve('did:plc:alice')).resolves.toEqual({ id: 'did:plc:alice' });

    vi.mocked(resolveDidDoc).mockResolvedValueOnce(null);
    await expect(config.identityResolver.didDocumentResolver.resolve('did:plc:missing')).rejects.toThrow('DID document not found');
  });
});
