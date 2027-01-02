import { describe, expect, it } from 'vitest';
import { buildSuccessCallbackUrl, getCallbackUrlError, getCancelCallbackUrl, isAllowedCallbackUrl } from '../callback-url';

describe('callback-url', () => {
  it('allows HTTPS callbacks', () => {
    expect(isAllowedCallbackUrl('https://app.example/callback')).toBe(true);
    expect(getCallbackUrlError('https://app.example/callback')).toBeNull();
  });

  it('allows HTTP loopback callbacks', () => {
    expect(isAllowedCallbackUrl('http://localhost:3000/callback')).toBe(true);
    expect(isAllowedCallbackUrl('http://127.0.0.1:3000/callback')).toBe(true);
    expect(isAllowedCallbackUrl('http://app.localhost:3000/callback')).toBe(true);
  });

  it('rejects non-HTTPS non-loopback callbacks', () => {
    expect(isAllowedCallbackUrl('http://example.com/callback')).toBe(false);
    expect(getCallbackUrlError('http://example.com/callback')).toBe('Invalid callback URL: HTTPS is required');
  });

  it('rejects invalid or script callbacks', () => {
    expect(isAllowedCallbackUrl('javascript:alert(1)')).toBe(false);
    expect(getCallbackUrlError('javascript:alert(1)')).toBe('Invalid callback URL: HTTPS is required');
    expect(isAllowedCallbackUrl('not a url')).toBe(false);
    expect(getCallbackUrlError('not a url')).toBe('Invalid callback URL');
  });

  it('rejects callback URLs containing credentials', () => {
    for (const callback of [
      'https://user:pass@app.example/callback',
      'https://user@app.example/callback',
      'http://user:pass@localhost:3000/callback',
    ]) {
      expect(isAllowedCallbackUrl(callback)).toBe(false);
      expect(getCallbackUrlError(callback)).toBe('Invalid callback URL');
    }
  });
});

describe('getCancelCallbackUrl', () => {
  it('returns the callback with error=access_denied and the atpstate', () => {
    const url = new URL(getCancelCallbackUrl('https://app.example/cb?returnTo=%2Fhome', 'atpstate-1', '1')!);
    expect(url.origin + url.pathname).toBe('https://app.example/cb');
    expect(url.searchParams.get('error')).toBe('access_denied');
    expect(url.searchParams.get('atpstate')).toBe('atpstate-1');
    expect(url.searchParams.get('returnTo')).toBe('/home');
    expect(url.searchParams.has('username')).toBe(false);
  });

  it.each([
    ['the client did not opt in (old SDK)', 'https://app.example/cb', 'atpstate-1', undefined],
    ['return_errors is not "1"', 'https://app.example/cb', 'atpstate-1', 'true'],
    ['there is no atpstate', 'https://app.example/cb', undefined, '1'],
    ['there is no callback', undefined, 'atpstate-1', '1'],
    ['the callback is not HTTPS', 'http://app.example/cb', 'atpstate-1', '1'],
    ['the callback is a javascript: URL', 'javascript:alert(1)', 'atpstate-1', '1'],
  ])('returns null when %s', (_label, callback, atpstate, returnErrors) => {
    expect(getCancelCallbackUrl(callback, atpstate, returnErrors)).toBeNull();
  });
});

describe('buildSuccessCallbackUrl (public protocol, read by @atpassport/client 0.2.x and 1.x)', () => {
  const identity = { handle: 'alice.bsky.social', did: 'did:plc:abc', pdsUrl: 'https://pds.example.com' };

  it('sends exactly username, handle, did, pdsurl and atpstate', () => {
    const url = new URL(buildSuccessCallbackUrl('https://app.example/cb', identity, 'atpstate-1'));
    expect([...url.searchParams.keys()]).toEqual(['username', 'handle', 'did', 'pdsurl', 'atpstate']);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      username: 'alice.bsky.social',
      handle: 'alice.bsky.social',
      did: 'did:plc:abc',
      pdsurl: 'https://pds.example.com',
      atpstate: 'atpstate-1',
    });
    expect(url.origin + url.pathname).toBe('https://app.example/cb');
  });

  it('keeps the app custom parameters on the callback', () => {
    const url = new URL(buildSuccessCallbackUrl('https://app.example/cb?returnTo=%2Fhome', identity, 's'));
    expect(url.searchParams.get('returnTo')).toBe('/home');
    expect(url.searchParams.get('username')).toBe('alice.bsky.social');
  });

  it('overwrites protocol parameters an attacker put on the callback', () => {
    const url = new URL(buildSuccessCallbackUrl('https://app.example/cb?did=did:plc:evil&atpstate=x', identity, 's'));
    expect(url.searchParams.getAll('did')).toEqual(['did:plc:abc']);
    expect(url.searchParams.getAll('atpstate')).toEqual(['s']);
  });

  it('omits atpstate when the client did not send one', () => {
    for (const state of [undefined, null, '']) {
      const url = new URL(buildSuccessCallbackUrl('https://app.example/cb', identity, state));
      expect(url.searchParams.has('atpstate')).toBe(false);
    }
  });

  it('never adds error or return_errors', () => {
    const url = new URL(buildSuccessCallbackUrl('https://app.example/cb', identity, 's'));
    expect(url.searchParams.has('error')).toBe(false);
    expect(url.searchParams.has('return_errors')).toBe(false);
  });

  it.each(['http://app.example/cb', 'javascript:alert(1)', 'not a url'])('rejects %s', callback => {
    expect(() => buildSuccessCallbackUrl(callback, identity, 's')).toThrow('Invalid callback URL');
  });
});
