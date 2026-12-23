import { describe, expect, it } from 'vitest';
import { readAtpstateCookie, serializeAtpstateCookie } from '@atpassport/client/core';
import { atpstateCookieOptions } from '../atpstate-cookie';

describe('atpstateCookieOptions', () => {
  it.each(['https', 'https:'])('keeps the SDK __Host- default for %s', (protocol) => {
    expect(atpstateCookieOptions(protocol)).toEqual({});
    expect(serializeAtpstateCookie('s', atpstateCookieOptions(protocol))).toMatch(/^__Host-atpstate=s;/);
  });

  it.each(['http', 'http:'])('uses a plain name for %s development', (protocol) => {
    expect(atpstateCookieOptions(protocol)).toEqual({ name: 'atpstate' });
    expect(readAtpstateCookie('atpstate=s', atpstateCookieOptions(protocol))).toBe('s');
  });
});
