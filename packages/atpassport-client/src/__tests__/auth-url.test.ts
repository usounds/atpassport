import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtPassport, AtPassportError } from '../index';

const callbackUrl = 'https://app.example/callback';

/** Simulates what the atpassport service appends to the callback on success. */
function simulateServerRedirect(authUrl: string, overrides: Record<string, string> = {}) {
  const auth = new URL(authUrl);
  const callback = new URL(auth.searchParams.get('callback')!);
  const params = {
    username: 'alice.bsky.social',
    handle: 'alice.bsky.social',
    did: 'did:plc:abc123',
    pdsurl: 'https://pds.example',
    atpstate: auth.searchParams.get('atpstate')!,
    ...overrides,
  };
  for (const [key, value] of Object.entries(params)) {
    callback.searchParams.set(key, value);
  }
  return callback.toString();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('generateAuthUrl', () => {
  it('defaults to the production service', () => {
    const { url } = new AtPassport({ callbackUrl }).generateAuthUrl();
    expect(new URL(url).origin + new URL(url).pathname).toBe('https://atpassport.net/authentication');
  });

  it.each(['en', 'ja', 'pt', 'de', 'fr', 'es'] as const)('prefixes the path with lang=%s', (lang) => {
    const { url } = new AtPassport({ callbackUrl, lang }).generateAuthUrl();
    expect(new URL(url).pathname).toBe(`/${lang}/authentication`);
  });

  it('strips a trailing slash from baseUrl and keeps its path', () => {
    const { url } = new AtPassport({ callbackUrl, baseUrl: 'https://host.example/passport/' }).generateAuthUrl();
    expect(new URL(url).href.split('?')[0]).toBe('https://host.example/passport/authentication');
  });

  it('keeps existing query parameters on callbackUrl', () => {
    const passport = new AtPassport({ callbackUrl: `${callbackUrl}?app=web` });
    const { url } = passport.generateAuthUrl({ returnTo: '/home' });
    const callback = new URL(new URL(url).searchParams.get('callback')!);
    expect(callback.searchParams.get('app')).toBe('web');
    expect(callback.searchParams.get('returnTo')).toBe('/home');
  });

  it('lets customParams override a same-named query on callbackUrl', () => {
    const passport = new AtPassport({ callbackUrl: `${callbackUrl}?mode=a` });
    const { url } = passport.generateAuthUrl({ mode: 'b' });
    const callback = new URL(new URL(url).searchParams.get('callback')!);
    expect(callback.searchParams.getAll('mode')).toEqual(['b']);
  });

  it('opts in to error callbacks with return_errors=1', () => {
    const passport = new AtPassport({ callbackUrl });
    expect(new URL(passport.generateAuthUrl().url).searchParams.get('return_errors')).toBe('1');
    expect(new URL(passport.generateAddUrl('a.bsky.social').url).searchParams.get('return_errors')).toBe('1');
  });

  it('does not put return_errors on the callback URL', () => {
    const { url } = new AtPassport({ callbackUrl }).generateAuthUrl();
    expect(new URL(new URL(url).searchParams.get('callback')!).searchParams.has('return_errors')).toBe(false);
  });

  it('issues a fresh, unguessable atpstate for every call', () => {
    const passport = new AtPassport({ callbackUrl });
    const states = new Set(Array.from({ length: 50 }, () => passport.generateAuthUrl().atpstate));
    expect(states.size).toBe(50);
    for (const state of states) {
      expect(state).toMatch(/^atpstate-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it('throws crypto_unavailable without the Web Crypto API', () => {
    vi.stubGlobal('crypto', {});
    expect(() => new AtPassport({ callbackUrl }).generateAuthUrl())
      .toThrow(expect.objectContaining({ code: 'crypto_unavailable' }));
  });

  it('rejects non-string required values passed from untyped JavaScript', () => {
    const passport = new AtPassport({ callbackUrl, requiredParams: ['n'] });
    expect(() => passport.generateAuthUrl({ n: 123 } as unknown as { n: string }))
      .toThrow(expect.objectContaining({ code: 'missing_params' }));
  });

  it('does not validate optional custom params that are empty', () => {
    const { url } = new AtPassport({ callbackUrl }).generateAuthUrl({ optional: '' });
    const callback = new URL(new URL(url).searchParams.get('callback')!);
    expect(callback.searchParams.get('optional')).toBe('');
  });
});

describe('generateAddUrl', () => {
  it('targets /add with the handle, callback and atpstate', () => {
    const { url, atpstate } = new AtPassport({ callbackUrl }).generateAddUrl('bob.bsky.social');
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/add');
    expect(parsed.searchParams.get('handle')).toBe('bob.bsky.social');
    expect(parsed.searchParams.get('callback')).toBe(callbackUrl);
    expect(parsed.searchParams.get('atpstate')).toBe(atpstate);
  });

  it('enforces requiredParams like generateAuthUrl', () => {
    const passport = new AtPassport({ callbackUrl, requiredParams: ['returnTo'] });
    // @ts-expect-error customParams is required
    expect(() => passport.generateAddUrl('bob.bsky.social'))
      .toThrow(expect.objectContaining({ code: 'missing_params' }));
  });
});

describe('constructor', () => {
  it('keeps the URL parse error as the cause of invalid_options', () => {
    try {
      new AtPassport({ callbackUrl: 'not a url' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AtPassportError);
      expect((error as AtPassportError).code).toBe('invalid_options');
      expect((error as AtPassportError).cause).toBeInstanceOf(TypeError);
    }
  });

  it.each(['it', '../admin', 'ja/../../x', ''])('rejects an unsupported lang %j from untyped JavaScript', (lang) => {
    expect(() => new AtPassport({ callbackUrl, lang: lang as 'en' }))
      .toThrow(expect.objectContaining({ code: 'invalid_options' }));
  });

  it('lists every reserved name used in requiredParams', () => {
    expect(() => new AtPassport({ callbackUrl, requiredParams: ['did', 'ok', 'atpstate'] }))
      .toThrow('Reserved callback parameters cannot be used in requiredParams: did, atpstate');
  });
});

describe('round trip: generate → atpassport redirect → parseCallback', () => {
  it('returns the selected account and custom params unchanged', () => {
    const passport = new AtPassport({ callbackUrl, requiredParams: ['returnTo'] });
    const returnTo = '/path?a=1&b=2#frag 日本語 +%';
    const { url, atpstate } = passport.generateAuthUrl({ returnTo, extra: 'x' });

    const result = passport.parseCallback(simulateServerRedirect(url), atpstate);

    expect(result).toEqual({
      username: 'alice.bsky.social',
      handle: 'alice.bsky.social',
      did: 'did:plc:abc123',
      pdsUrl: 'https://pds.example',
      atpstate,
      customParams: { returnTo, extra: 'x' },
    });
  });

  it('works for the add flow, which historically only sent handle', () => {
    const passport = new AtPassport({ callbackUrl });
    const { url, atpstate } = passport.generateAddUrl('alice.bsky.social');
    const callback = new URL(simulateServerRedirect(url));
    callback.searchParams.delete('username');

    expect(passport.parseCallback(callback, atpstate).username).toBe('alice.bsky.social');
  });

  it('reports a cancel from atpassport as access_denied', () => {
    const passport = new AtPassport({ callbackUrl, requiredParams: ['returnTo'] });
    const { url, atpstate } = passport.generateAuthUrl({ returnTo: '/home' });
    const auth = new URL(url);
    const callback = new URL(auth.searchParams.get('callback')!);
    callback.searchParams.set('error', 'access_denied');
    callback.searchParams.set('atpstate', auth.searchParams.get('atpstate')!);

    expect(() => passport.parseCallback(callback, atpstate))
      .toThrow(expect.objectContaining({ code: 'access_denied' }));
  });

  it('rejects a callback that carries the state of a different login attempt', () => {
    const passport = new AtPassport({ callbackUrl });
    const first = passport.generateAuthUrl();
    const second = passport.generateAuthUrl();

    expect(() => passport.parseCallback(simulateServerRedirect(first.url), second.atpstate))
      .toThrow(expect.objectContaining({ code: 'state_mismatch' }));
  });

  it('preserves an existing callbackUrl query through the round trip', () => {
    const passport = new AtPassport({ callbackUrl: `${callbackUrl}?app=web` });
    const { url, atpstate } = passport.generateAuthUrl();
    expect(passport.parseCallback(simulateServerRedirect(url), atpstate).customParams).toEqual({ app: 'web' });
  });
});
