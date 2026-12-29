import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AtPassport,
  clearAtpstateCookie,
  readAtpstateCookie,
  serializeAtpstateCookie,
  setAtpstateCookie,
} from '../index';

const DEV = { name: 'atpstate' } as const;

const expectCode = (fn: () => unknown, code: string) =>
  expect(fn).toThrow(expect.objectContaining({ name: 'AtPassportError', code }));

/** Captures what the helper writes to document.cookie. */
function captureCookieWrites() {
  const writes: string[] = [];
  vi.spyOn(document, 'cookie', 'set').mockImplementation(v => { writes.push(v); });
  return writes;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.cookie = 'atpstate=; Path=/; Max-Age=0';
});

describe('serializeAtpstateCookie', () => {
  it('uses a __Host- cookie with safe defaults', () => {
    expect(serializeAtpstateCookie('atpstate-abc')).toBe(
      '__Host-atpstate=atpstate-abc; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('applies options with a non-prefixed name', () => {
    expect(serializeAtpstateCookie('s', {
      name: 'my_state',
      path: '/auth/callback',
      domain: 'app.example',
      maxAge: 120,
      secure: false,
      httpOnly: false,
    })).toBe('my_state=s; Path=/auth/callback; Max-Age=120; Domain=app.example; SameSite=Lax');
  });

  it('supports plain-http local development with name: "atpstate"', () => {
    expect(serializeAtpstateCookie('s', { ...DEV, secure: false }))
      .toBe('atpstate=s; Path=/; Max-Age=600; HttpOnly; SameSite=Lax');
  });

  it('always uses SameSite=Lax so the cookie survives the redirect back from atpassport', () => {
    expect(serializeAtpstateCookie('s', { ...DEV, secure: false })).toContain('SameSite=Lax');
  });

  it('encodes the value', () => {
    expect(serializeAtpstateCookie('a;b c')).toMatch(/^__Host-atpstate=a%3Bb%20c;/);
  });

  describe('__Host- / __Secure- prefix rules (cookie tossing protection)', () => {
    it.each([
      ['the default name without Secure', { secure: false }],
      ['the default name with a narrower path', { path: '/callback' }],
      ['the default name with a Domain', { domain: 'example.com' }],
      ['a custom __Host- name without Secure', { name: '__Host-x', secure: false }],
      ['a case-variant __host- name with a Domain', { name: '__host-x', domain: 'example.com' }],
      ['a __Secure- name without Secure', { name: '__Secure-x', secure: false }],
    ])('rejects %s instead of letting the browser drop it silently', (_label, options) => {
      expectCode(() => serializeAtpstateCookie('s', options), 'invalid_options');
    });

    it('allows __Secure- with a path and domain', () => {
      expect(serializeAtpstateCookie('s', { name: '__Secure-x', path: '/cb', domain: 'example.com' }))
        .toBe('__Secure-x=s; Path=/cb; Max-Age=600; Domain=example.com; HttpOnly; Secure; SameSite=Lax');
    });
  });

  it.each([
    ['an empty atpstate', () => serializeAtpstateCookie('')],
    ['a name with "="', () => serializeAtpstateCookie('s', { name: 'a=b' })],
    ['a name with a space', () => serializeAtpstateCookie('s', { name: 'a b' })],
    ['a path with ";" (attribute injection)', () => serializeAtpstateCookie('s', { ...DEV, path: '/; Domain=evil.test' })],
    ['a path with CRLF (header injection)', () => serializeAtpstateCookie('s', { ...DEV, path: '/\r\nX-Evil: 1' })],
    ['a domain with ";"', () => serializeAtpstateCookie('s', { ...DEV, domain: 'a.example; Secure' })],
    ['a negative maxAge', () => serializeAtpstateCookie('s', { maxAge: -1 })],
    ['a fractional maxAge', () => serializeAtpstateCookie('s', { maxAge: 1.5 })],
    ['NaN maxAge', () => serializeAtpstateCookie('s', { maxAge: Number.NaN })],
  ])('rejects %s', (_label, fn) => {
    expectCode(fn, 'invalid_options');
  });
});

describe('clearAtpstateCookie', () => {
  it('expires the default __Host- cookie', () => {
    expect(clearAtpstateCookie()).toBe('__Host-atpstate=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  });

  it('expires a custom cookie with matching attributes', () => {
    expect(clearAtpstateCookie({ ...DEV, path: '/cb' })).toBe(
      'atpstate=; Path=/cb; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('ignores a maxAge option', () => {
    expect(clearAtpstateCookie({ maxAge: 999 })).toContain('Max-Age=0');
  });

  it('deletes a browser-set cookie from document.cookie with httpOnly: false', () => {
    // jsdom serves http://localhost:3000, so use the plain-http dev options
    setAtpstateCookie('atpstate-dev', DEV);
    document.cookie = clearAtpstateCookie({ ...DEV, secure: false, httpOnly: false });
    expect(readAtpstateCookie(document.cookie, DEV)).toBe('');
  });

  it('cannot delete from document.cookie with the default HttpOnly value', () => {
    setAtpstateCookie('atpstate-dev', DEV);
    document.cookie = clearAtpstateCookie({ ...DEV, secure: false });
    expect(readAtpstateCookie(document.cookie, DEV)).toBe('atpstate-dev');
    document.cookie = clearAtpstateCookie({ ...DEV, secure: false, httpOnly: false });
  });
});

describe('readAtpstateCookie', () => {
  it.each([
    ['the only cookie', '__Host-atpstate=s1', 's1'],
    ['among others', 'a=1; __Host-atpstate=s2; b=2', 's2'],
    ['without spaces', 'a=1;__Host-atpstate=s3', 's3'],
    ['URL-encoded', '__Host-atpstate=a%3Bb', 'a;b'],
    ['quoted', '__Host-atpstate="s4"', 's4'],
  ])('reads %s', (_label, header, expected) => {
    expect(readAtpstateCookie(header)).toBe(expected);
  });

  it('ignores a plain "atpstate" cookie planted by a sibling subdomain', () => {
    // Browsers send the narrower-path (planted) cookie first.
    expect(readAtpstateCookie('atpstate=attacker-known; __Host-atpstate=real')).toBe('real');
    expect(readAtpstateCookie('atpstate=attacker-known')).toBe('');
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty header', ''],
    ['a header without it', 'a=1; b=2'],
    ['a cookie whose name only contains it', 'x__Host-atpstate=s; __Host-atpstatex=s'],
    ['malformed percent-encoding', '__Host-atpstate=%E0%A4%A'],
  ])('returns "" for %s', (_label, header) => {
    expect(readAtpstateCookie(header)).toBe('');
  });

  it('reads a custom cookie name', () => {
    expect(readAtpstateCookie('__Host-atpstate=x; atpstate=y', DEV)).toBe('y');
  });

  it('round-trips with serializeAtpstateCookie', () => {
    const header = serializeAtpstateCookie('atpstate-1234').split(';')[0];
    expect(readAtpstateCookie(header)).toBe('atpstate-1234');
  });
});

describe('setAtpstateCookie', () => {
  it('writes a Secure __Host- cookie on https pages', () => {
    vi.stubGlobal('location', { protocol: 'https:' });
    const writes = captureCookieWrites();
    setAtpstateCookie('s');
    expect(writes).toEqual(['__Host-atpstate=s; Path=/; Max-Age=600; Secure; SameSite=Lax']);
  });

  it('never sets HttpOnly (browsers reject it from document.cookie)', () => {
    vi.stubGlobal('location', { protocol: 'https:' });
    const writes = captureCookieWrites();
    setAtpstateCookie('s');
    expect(writes[0]).not.toContain('HttpOnly');
  });

  it('refuses the default __Host- name on http pages with a hint', () => {
    vi.stubGlobal('location', { protocol: 'http:' });
    expect(() => setAtpstateCookie('s')).toThrow(expect.objectContaining({
      code: 'invalid_options',
      message: expect.stringContaining('{ name: "atpstate" }'),
    }));
  });

  it('works on http pages with name: "atpstate" and is readable back', () => {
    // jsdom serves http://localhost:3000
    setAtpstateCookie('atpstate-dev', DEV);
    expect(readAtpstateCookie(document.cookie, DEV)).toBe('atpstate-dev');
  });

  it('throws outside the browser', () => {
    vi.stubGlobal('document', undefined);
    expectCode(() => setAtpstateCookie('s'), 'invalid_options');
  });

  it('rejects an empty atpstate', () => {
    expectCode(() => setAtpstateCookie('', DEV), 'invalid_options');
  });
});

describe('end to end with a server-side redirect', () => {
  const passport = new AtPassport({ callbackUrl: 'https://app.example/callback' });

  function callbackFor(url: string, atpstate: string) {
    const callback = new URL(new URL(url).searchParams.get('callback')!);
    callback.searchParams.set('username', 'alice.bsky.social');
    callback.searchParams.set('did', 'did:plc:abc');
    callback.searchParams.set('pdsurl', 'https://pds.example');
    callback.searchParams.set('atpstate', atpstate);
    return callback;
  }

  it('sets the cookie on login and verifies it on callback', () => {
    const { url, atpstate } = passport.generateAuthUrl();
    const setCookie = serializeAtpstateCookie(atpstate);

    const request = new Request(callbackFor(url, atpstate), {
      headers: { cookie: `theme=dark; ${setCookie.split(';')[0]}` },
    });

    const result = passport.parseCallback(request, readAtpstateCookie(request.headers.get('cookie')));
    expect(result.username).toBe('alice.bsky.social');
  });

  it('defeats cookie tossing: a planted plain cookie cannot satisfy the state check', () => {
    // Attacker on evil.app.example plants `atpstate=known` for app.example and
    // sends the victim a callback carrying that state.
    const forged = callbackFor(passport.generateAuthUrl().url, 'known');
    const request = new Request(forged, { headers: { cookie: 'atpstate=known' } });

    expectCode(() => passport.parseCallback(request, readAtpstateCookie(request.headers.get('cookie'))), 'missing_state');
  });

  it('fails closed when the cookie is gone', () => {
    const { url, atpstate } = passport.generateAuthUrl();
    expectCode(() => passport.parseCallback(callbackFor(url, atpstate), readAtpstateCookie(null)), 'missing_state');
  });
});
