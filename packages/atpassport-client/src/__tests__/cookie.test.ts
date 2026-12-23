import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AtPassport,
  clearAtpstateCookie,
  readAtpstateCookie,
  serializeAtpstateCookie,
  setAtpstateCookie,
} from '../index';

const expectCode = (fn: () => unknown, code: string) =>
  expect(fn).toThrow(expect.objectContaining({ name: 'AtPassportError', code }));

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'atpstate=; Path=/; Max-Age=0';
  document.cookie = 'custom=; Path=/; Max-Age=0';
});

describe('serializeAtpstateCookie', () => {
  it('uses safe defaults', () => {
    expect(serializeAtpstateCookie('atpstate-abc')).toBe(
      'atpstate=atpstate-abc; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('applies options', () => {
    expect(serializeAtpstateCookie('s', {
      name: 'my_state',
      path: '/auth/callback',
      domain: 'app.example',
      maxAge: 120,
      secure: false,
      httpOnly: false,
    })).toBe('my_state=s; Path=/auth/callback; Max-Age=120; Domain=app.example; SameSite=Lax');
  });

  it('always uses SameSite=Lax so the cookie survives the redirect back from @passport', () => {
    expect(serializeAtpstateCookie('s', { secure: false })).toContain('SameSite=Lax');
  });

  it('encodes the value', () => {
    expect(serializeAtpstateCookie('a;b c')).toMatch(/^atpstate=a%3Bb%20c;/);
  });

  it.each([
    ['an empty atpstate', () => serializeAtpstateCookie('')],
    ['a name with "="', () => serializeAtpstateCookie('s', { name: 'a=b' })],
    ['a name with a space', () => serializeAtpstateCookie('s', { name: 'a b' })],
    ['a path with ";" (attribute injection)', () => serializeAtpstateCookie('s', { path: '/; Domain=evil.test' })],
    ['a path with CRLF (header injection)', () => serializeAtpstateCookie('s', { path: '/\r\nX-Evil: 1' })],
    ['a domain with ";"', () => serializeAtpstateCookie('s', { domain: 'a.example; Secure' })],
    ['a negative maxAge', () => serializeAtpstateCookie('s', { maxAge: -1 })],
    ['a fractional maxAge', () => serializeAtpstateCookie('s', { maxAge: 1.5 })],
    ['NaN maxAge', () => serializeAtpstateCookie('s', { maxAge: Number.NaN })],
  ])('rejects %s', (_label, fn) => {
    expectCode(fn, 'invalid_options');
  });
});

describe('clearAtpstateCookie', () => {
  it('expires the cookie with matching attributes', () => {
    expect(clearAtpstateCookie({ path: '/cb' })).toBe(
      'atpstate=; Path=/cb; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('ignores a maxAge option', () => {
    expect(clearAtpstateCookie({ maxAge: 999 })).toContain('Max-Age=0');
  });
});

describe('readAtpstateCookie', () => {
  it.each([
    ['the only cookie', 'atpstate=s1', 's1'],
    ['among others', 'a=1; atpstate=s2; b=2', 's2'],
    ['without spaces', 'a=1;atpstate=s3', 's3'],
    ['URL-encoded', 'atpstate=a%3Bb', 'a;b'],
    ['quoted', 'atpstate="s4"', 's4'],
    ['the first of duplicates', 'atpstate=first; atpstate=second', 'first'],
  ])('reads %s', (_label, header, expected) => {
    expect(readAtpstateCookie(header)).toBe(expected);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty header', ''],
    ['a header without it', 'a=1; b=2'],
    ['a cookie whose name only contains it', 'xatpstate=s; atpstatex=s'],
    ['malformed percent-encoding', 'atpstate=%E0%A4%A'],
  ])('returns "" for %s', (_label, header) => {
    expect(readAtpstateCookie(header)).toBe('');
  });

  it('reads a custom cookie name', () => {
    expect(readAtpstateCookie('atpstate=x; my_state=y', { name: 'my_state' })).toBe('y');
  });

  it('round-trips with serializeAtpstateCookie', () => {
    const header = serializeAtpstateCookie('atpstate-1234').split(';')[0];
    expect(readAtpstateCookie(header)).toBe('atpstate-1234');
  });
});

describe('setAtpstateCookie', () => {
  it('writes a cookie readable by readAtpstateCookie', () => {
    setAtpstateCookie('atpstate-browser');
    expect(readAtpstateCookie(document.cookie)).toBe('atpstate-browser');
  });

  it('never sets HttpOnly (browsers reject it from document.cookie)', () => {
    const writes: string[] = [];
    vi.spyOn(document, 'cookie', 'set').mockImplementation(v => { writes.push(v); });
    setAtpstateCookie('s');
    expect(writes[0]).not.toContain('HttpOnly');
    vi.restoreAllMocks();
  });

  it('adds Secure only on https pages by default', () => {
    const writes: string[] = [];
    vi.spyOn(document, 'cookie', 'set').mockImplementation(v => { writes.push(v); });

    vi.stubGlobal('location', { protocol: 'http:' });
    setAtpstateCookie('s');
    vi.stubGlobal('location', { protocol: 'https:' });
    setAtpstateCookie('s');
    setAtpstateCookie('s', { secure: false });

    expect(writes[0]).not.toContain('Secure');
    expect(writes[1]).toContain('Secure');
    expect(writes[2]).not.toContain('Secure');
    vi.restoreAllMocks();
  });

  it('throws outside the browser', () => {
    vi.stubGlobal('document', undefined);
    expectCode(() => setAtpstateCookie('s'), 'invalid_options');
  });

  it('rejects an empty atpstate', () => {
    expectCode(() => setAtpstateCookie(''), 'invalid_options');
  });
});

describe('end to end with a server-side redirect', () => {
  it('sets the cookie on login and verifies it on callback', () => {
    const passport = new AtPassport({ callbackUrl: 'https://app.example/callback' });

    // 1. /login handler
    const { url, atpstate } = passport.generateAuthUrl();
    const setCookie = serializeAtpstateCookie(atpstate);

    // 2. browser sends the cookie back on the callback request
    const cookieHeader = `theme=dark; ${setCookie.split(';')[0]}`;
    const callback = new URL(new URL(url).searchParams.get('callback')!);
    callback.searchParams.set('username', 'alice.bsky.social');
    callback.searchParams.set('did', 'did:plc:abc');
    callback.searchParams.set('pdsurl', 'https://pds.example');
    callback.searchParams.set('atpstate', atpstate);
    const request = new Request(callback, { headers: { cookie: cookieHeader } });

    // 3. /callback handler
    const result = passport.parseCallback(request, readAtpstateCookie(request.headers.get('cookie')));
    expect(result.username).toBe('alice.bsky.social');
  });

  it('fails closed when the cookie is gone', () => {
    const passport = new AtPassport({ callbackUrl: 'https://app.example/callback' });
    const { atpstate } = passport.generateAuthUrl();
    const url = `https://app.example/callback?username=a.example&did=did:plc:a&pdsurl=https://p.example&atpstate=${atpstate}`;
    expectCode(() => passport.parseCallback(url, readAtpstateCookie(null)), 'missing_state');
  });
});
