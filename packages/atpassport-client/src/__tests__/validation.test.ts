import { describe, expect, it } from 'vitest';
import { AtPassport, parseHandleAssistToken, requestHandleAssist } from '../index';

/**
 * Every entry point that accepts a handle or DID must apply the same rules.
 * Each case runs through both parseCallback and the FedCM token parser.
 */
const callbackUrl = 'https://app.example/cb';
const prod = new AtPassport({ callbackUrl });
const devUrl = 'http://localhost:3000/cb';
const dev = new AtPassport({ callbackUrl: devUrl });

function viaCallback(passport: AtPassport, base: string, username: string, did: string) {
  const url = new URL(base);
  url.searchParams.set('username', username);
  url.searchParams.set('did', did);
  url.searchParams.set('pdsurl', 'https://pds.example');
  url.searchParams.set('atpstate', 's');
  return passport.parseCallback(url, 's');
}

const viaToken = (username: string, did: string) =>
  parseHandleAssistToken(JSON.stringify({ v: 1, did, username }));

const expectCode = (fn: () => unknown, code: string) =>
  expect(fn).toThrow(expect.objectContaining({ name: 'AtPassportError', code }));

describe('DID rules (SSRF via did:web resolution)', () => {
  it.each([
    'did:plc:abc123',
    'did:plc:ewvi7nxzyoun6zhxrhs64oiz',
    'did:web:example.com',
    'did:web:alice.bsky.social',
  ])('accepts %s everywhere', (did) => {
    expect(viaCallback(prod, callbackUrl, 'alice.bsky.social', did).did).toBe(did);
    expect(viaToken('alice.bsky.social', did).did).toBe(did);
  });

  it.each([
    ['a non-atproto method (did:key)', 'did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK'],
    ['a non-atproto method (did:example)', 'did:example:123'],
    ['did:web on loopback', 'did:web:localhost'],
    ['did:web on loopback with a port', 'did:web:localhost%3A6379'],
    ['did:web on 127.0.0.1', 'did:web:127.0.0.1'],
    ['did:web on cloud metadata', 'did:web:169.254.169.254'],
    ['did:web on a private IP', 'did:web:10.0.0.5'],
    ['did:web on an IPv6 literal', 'did:web:%5B%3A%3A1%5D'],
    ['did:web on an internal TLD', 'did:web:metadata.google.internal'],
    ['did:web on .local', 'did:web:printer.local'],
    ['did:web on a single-label host', 'did:web:intranet'],
    ['did:web with a port on a public host', 'did:web:example.com%3A8443'],
    ['path-based did:web (unsupported by atproto)', 'did:web:example.com:user:alice'],
    ['did:web smuggling credentials', 'did:web:user%40example.com'],
    ['did:web smuggling a path', 'did:web:example.com%2Fadmin'],
    ['did:web with malformed escapes', 'did:web:%E0%A4%A'],
  ])('rejects %s everywhere', (_label, did) => {
    expectCode(() => viaCallback(prod, callbackUrl, 'alice.bsky.social', did), 'invalid_callback');
    expectCode(() => viaToken('alice.bsky.social', did), 'invalid_token');
  });

  it.each(['did:web:localhost', 'did:web:localhost%3A2583', 'did:web:127.0.0.1%3A2583'])(
    'accepts the loopback did:web %s only when the app itself runs on loopback',
    (did) => {
      expect(viaCallback(dev, devUrl, 'alice.bsky.social', did).did).toBe(did);
    },
  );

  it('still rejects private did:web hosts in local development', () => {
    expectCode(() => viaCallback(dev, devUrl, 'alice.bsky.social', 'did:web:10.0.0.5'), 'invalid_callback');
  });
});

describe('handle rules (SSRF via handle resolution)', () => {
  it.each(['alice.bsky.social', 'alice.test', 'xn--bcher-kva.example.com'])('accepts %s everywhere', (handle) => {
    expect(viaCallback(prod, callbackUrl, handle, 'did:plc:abc').username).toBe(handle);
    expect(viaToken(handle, 'did:plc:abc').username).toBe(handle);
  });

  it.each([
    'metadata.google.internal',
    'admin.localhost',
    'printer.local',
    '1.0.0.127.in-addr.arpa',
    'abcdefghijklmnop.onion',
    'alice.example',
    'alice.invalid',
    'alice.alt',
    'ALICE.INTERNAL',
  ])('rejects the atproto-disallowed TLD in %s everywhere', (handle) => {
    expectCode(() => viaCallback(prod, callbackUrl, handle, 'did:plc:abc'), 'invalid_callback');
    expectCode(() => viaToken(handle, 'did:plc:abc'), 'invalid_token');
  });
});

describe('pdsurl host rules', () => {
  it.each([
    ['an internal TLD', 'https://metadata.google.internal'],
    ['.local', 'https://pds.local'],
    ['.onion', 'https://abcdefghijklmnop.onion'],
    ['a single-label host', 'https://intranet'],
    ['a trailing-dot internal host', 'https://metadata.google.internal.'],
    ['a trailing-dot localhost', 'https://localhost.'],
  ])('rejects %s', (_label, pdsurl) => {
    const url = new URL(callbackUrl);
    url.searchParams.set('username', 'alice.bsky.social');
    url.searchParams.set('did', 'did:plc:abc');
    url.searchParams.set('pdsurl', pdsurl);
    url.searchParams.set('atpstate', 's');
    expectCode(() => prod.parseCallback(url, 's'), 'invalid_callback');
  });
});

describe('generateAddUrl argument', () => {
  it.each(['alice.bsky.social', 'alice.test', 'did:plc:abc123', 'did:web:example.com'])('accepts %s', (value) => {
    expect(new URL(prod.generateAddUrl(value).url).searchParams.get('handle')).toBe(value);
  });

  it.each(['', 'not a handle <x>', 'alice', 'alice.internal', 'did:web:localhost', 'did:key:z6Mk'])(
    'rejects %j',
    (value) => {
      expectCode(() => prod.generateAddUrl(value), 'invalid_options');
    },
  );

  it('rejects non-strings from untyped JavaScript', () => {
    expectCode(() => prod.generateAddUrl(undefined as unknown as string), 'invalid_options');
  });
});

describe('configured URLs (callbackUrl, baseUrl, fedcm.configURL)', () => {
  it.each([
    ['https callbackUrl', { callbackUrl: 'https://app.example/cb' }],
    ['loopback http callbackUrl', { callbackUrl: 'http://localhost:3000/cb' }],
    ['127.0.0.1 http callbackUrl', { callbackUrl: 'http://127.0.0.1:3000/cb' }],
    ['loopback http baseUrl', { callbackUrl, baseUrl: 'http://localhost:3001' }],
    ['https configURL', { callbackUrl, fedcm: { configURL: 'https://idp.example/config.json' } }],
  ])('accepts %s', (_label, options) => {
    expect(() => new AtPassport(options)).not.toThrow();
  });

  it.each([
    ['plain-http callbackUrl', { callbackUrl: 'http://app.example/cb' }],
    ['javascript: callbackUrl', { callbackUrl: 'javascript:alert(1)' }],
    ['callbackUrl with credentials', { callbackUrl: 'https://user:pass@app.example/cb' }],
    ['plain-http baseUrl', { callbackUrl, baseUrl: 'http://atpassport.net' }],
    ['javascript: baseUrl', { callbackUrl, baseUrl: 'javascript:alert(1)//' }],
    ['data: baseUrl', { callbackUrl, baseUrl: 'data:text/html,x' }],
    ['relative baseUrl', { callbackUrl, baseUrl: '/passport' }],
    ['plain-http configURL', { callbackUrl, fedcm: { configURL: 'http://idp.example/config.json' } }],
  ])('rejects %s at construction', (_label, options) => {
    expectCode(() => new AtPassport(options), 'invalid_options');
  });

  it('validates configURL in the standalone requestHandleAssist before contacting the browser', async () => {
    await expect(requestHandleAssist({ configURL: 'javascript:alert(1)' }))
      .rejects.toMatchObject({ code: 'invalid_options' });
  });
});

describe('error messages do not echo request data', () => {
  it.each([
    ["a quote in the path", "https://app.example/cb'onmouseover=alert(1)'?atpstate=s"],
    ['a foreign origin', 'https://evil.example/cb?atpstate=s'],
  ])('callback_mismatch omits the received URL for %s', (_label, url) => {
    try {
      prod.parseCallback(url, 's');
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toMatch(/onmouseover|evil\.example/);
    }
  });
});
