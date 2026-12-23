import { describe, expect, it } from 'vitest';
import { AtPassport } from '../index';

const callbackUrl = 'https://app.example/callback';
const passport = new AtPassport({ callbackUrl });

function callback(overrides: Record<string, string | null> = {}, base = callbackUrl) {
  const url = new URL(base);
  const params: Record<string, string | null> = {
    username: 'alice.bsky.social',
    did: 'did:plc:abc123',
    pdsurl: 'https://pds.example',
    atpstate: 's',
    ...overrides,
  };
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) url.searchParams.set(key, value);
  }
  return url.toString();
}

const expectCode = (fn: () => unknown, code: string) =>
  expect(fn).toThrow(expect.objectContaining({ name: 'AtPassportError', code }));

describe('parseCallback: callback URL matching', () => {
  it('treats a trailing slash as a different path', () => {
    expectCode(() => passport.parseCallback(callback({}, `${callbackUrl}/`), 's'), 'callback_mismatch');
  });

  it('rejects a different scheme or port', () => {
    expectCode(() => passport.parseCallback(callback({}, 'http://app.example/callback'), 's'), 'callback_mismatch');
    expectCode(() => passport.parseCallback(callback({}, 'https://app.example:8443/callback'), 's'), 'callback_mismatch');
  });

  it('rejects a lookalike subdomain', () => {
    expectCode(() => passport.parseCallback(callback({}, 'https://app.example.evil.test/callback'), 's'), 'callback_mismatch');
  });

  it('normalizes the default port and host case', () => {
    expect(passport.parseCallback(callback({}, 'https://APP.example:443/callback'), 's').did).toBe('did:plc:abc123');
  });

  it('ignores a fragment on the callback URL', () => {
    expect(passport.parseCallback(`${callback()}#section`, 's').username).toBe('alice.bsky.social');
  });

  it('checks the URL before the state, so a foreign URL never reports state errors', () => {
    expectCode(() => passport.parseCallback(callback({ atpstate: null }, 'https://evil.test/callback'), 's'), 'callback_mismatch');
  });
});

describe('parseCallback: atpstate', () => {
  it('is case-sensitive', () => {
    expectCode(() => passport.parseCallback(callback({ atpstate: 'S' }), 's'), 'state_mismatch');
  });

  it('does not accept a prefix of the expected state', () => {
    expectCode(() => passport.parseCallback(callback({ atpstate: 'atpstate-1' }), 'atpstate-12'), 'state_mismatch');
  });

  it('rejects an empty atpstate in the URL', () => {
    expectCode(() => passport.parseCallback(callback({ atpstate: '' }), 's'), 'missing_state');
  });

  it('checks the state before the account fields', () => {
    expectCode(() => passport.parseCallback(callback({ did: 'bad' }), 'other'), 'state_mismatch');
  });
});

describe('parseCallback: username / handle', () => {
  it('lowercases the handle', () => {
    expect(passport.parseCallback(callback({ username: 'Alice.BSKY.social' }), 's')).toMatchObject({
      username: 'alice.bsky.social',
      handle: 'alice.bsky.social',
    });
  });

  it.each([
    ['a single label', 'alice'],
    ['a leading hyphen', '-alice.bsky.social'],
    ['a numeric TLD', 'alice.bsky.123'],
    ['an empty label', 'alice..social'],
    ['a trailing dot', 'alice.bsky.social.'],
    ['a label longer than 63 chars', `${'a'.repeat(64)}.example`],
    ['more than 253 chars', `${'a'.repeat(60)}.`.repeat(5) + 'com'],
    ['a scheme', 'https://alice.bsky.social'],
    ['an @ prefix', '@alice.bsky.social'],
  ])('rejects %s', (_label, username) => {
    expectCode(() => passport.parseCallback(callback({ username }), 's'), 'invalid_callback');
  });

  it('accepts a 63-char label', () => {
    const username = `${'a'.repeat(63)}.example`;
    expect(passport.parseCallback(callback({ username }), 's').username).toBe(username);
  });

  it('rejects an invalid username even if a valid handle is present', () => {
    expectCode(
      () => passport.parseCallback(callback({ username: 'bad', handle: 'alice.bsky.social' }), 's'),
      'invalid_callback',
    );
  });
});

describe('parseCallback: did', () => {
  it.each(['did:plc:abc123', 'did:web:example.com', 'did:web:localhost%3A3000'])('accepts %s', (did) => {
    expect(passport.parseCallback(callback({ did }), 's').did).toBe(did);
  });

  it.each(['did:plc:', 'did:PLC:abc', 'plc:abc', 'did:plc:abc def', ''])('rejects %j', (did) => {
    expectCode(() => passport.parseCallback(callback({ did }), 's'), 'invalid_callback');
  });
});

describe('parseCallback: pdsurl (SSRF hardening)', () => {
  it.each([
    'https://pds.example',
    'https://pds.example:8443/path',
    'https://bsky.social',
    'https://8.8.8.8',
  ])('accepts the public URL %s', (pdsurl) => {
    expect(passport.parseCallback(callback({ pdsurl }), 's').pdsUrl).toBe(pdsurl);
  });

  it.each([
    ['plain http', 'http://pds.example'],
    ['http loopback', 'http://localhost:2583'],
    ['https loopback', 'https://localhost'],
    ['a *.localhost host', 'https://pds.localhost'],
    ['127.0.0.0/8', 'https://127.0.0.2'],
    ['a decimal-encoded loopback IP', 'https://2130706433'],
    ['a hex-encoded loopback IP', 'https://0x7f.0.0.1'],
    ['IPv6 loopback', 'https://[::1]'],
    ['IPv4-mapped IPv6', 'https://[::ffff:127.0.0.1]'],
    ['IPv6 link-local', 'https://[fe80::1]'],
    ['IPv6 ULA', 'https://[fd00::1]'],
    ['cloud metadata (169.254/16)', 'https://169.254.169.254/latest/meta-data'],
    ['10/8', 'https://10.0.0.5'],
    ['172.16/12', 'https://172.20.1.1'],
    ['192.168/16', 'https://192.168.1.1'],
    ['CGNAT 100.64/10', 'https://100.100.100.100'],
    ['0.0.0.0', 'https://0.0.0.0'],
    ['multicast', 'https://224.0.0.1'],
    ['embedded credentials', 'https://user:pass@pds.example'],
    ['a lookalike of localhost', 'http://localhost.evil.test'],
    ['ftp', 'ftp://pds.example'],
    ['data:', 'data:text/html,hi'],
    ['javascript:', 'javascript:alert(1)'],
    ['a relative URL', '/relative'],
    ['an empty value', ''],
  ])('rejects %s', (_label, pdsurl) => {
    expectCode(() => passport.parseCallback(callback({ pdsurl }), 's'), 'invalid_callback');
  });

  it.each([
    ['172.15.x (just outside 172.16/12)', 'https://172.15.0.1'],
    ['172.32.x (just outside 172.16/12)', 'https://172.32.0.1'],
    ['100.63.x (just outside CGNAT)', 'https://100.63.0.1'],
    ['a hostname that merely starts with a private prefix', 'https://10.example'],
  ])('does not over-block %s', (_label, pdsurl) => {
    expect(passport.parseCallback(callback({ pdsurl }), 's').pdsUrl).toBe(pdsurl);
  });

  describe('when the app itself runs on loopback (local development)', () => {
    const devUrl = 'http://localhost:3000/callback';
    const dev = new AtPassport({ callbackUrl: devUrl });

    it.each(['http://localhost:2583', 'http://127.0.0.1:2583', 'http://[::1]:2583', 'http://pds.localhost', 'https://localhost'])(
      'accepts the loopback PDS %s',
      (pdsurl) => {
        expect(dev.parseCallback(callback({ pdsurl }, devUrl), 's').pdsUrl).toBe(pdsurl);
      },
    );

    it.each(['http://pds.example', 'https://10.0.0.5', 'https://169.254.169.254'])('still rejects %s', (pdsurl) => {
      expectCode(() => dev.parseCallback(callback({ pdsurl }, devUrl), 's'), 'invalid_callback');
    });
  });
});

describe('parseCallback: custom params', () => {
  it('excludes every reserved name from customParams', () => {
    const result = passport.parseCallback(callback({ handle: 'alice.bsky.social', other: '1' }), 's');
    expect(result.customParams).toEqual({ other: '1' });
  });

  it('treats a whitespace-only required value as missing', () => {
    const strict = new AtPassport({ callbackUrl, requiredParams: ['session'] });
    expectCode(() => strict.parseCallback(callback({ session: '   ' }), 's'), 'missing_params');
  });

  it('keeps the last value of a repeated custom param', () => {
    const url = `${callback()}&tag=a&tag=b`;
    expect(passport.parseCallback(url, 's').customParams.tag).toBe('b');
  });
});

describe('parseCallback: error callbacks (cancel)', () => {
  const errorCallback = (error: string, state = 's') =>
    `${callbackUrl}?error=${encodeURIComponent(error)}&atpstate=${state}`;

  it('throws access_denied when the user cancelled', () => {
    try {
      passport.parseCallback(errorCallback('access_denied'), 's');
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: 'access_denied', serviceError: 'access_denied' });
    }
  });

  it('never echoes the raw error value in the message (XSS hardening)', () => {
    const payload = '<img src=x onerror=alert(1)>';
    try {
      passport.parseCallback(errorCallback(payload), 's');
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: 'service_error', serviceError: undefined });
      expect((error as Error).message).not.toContain('<');
      expect((error as Error).message).not.toContain('onerror');
    }
  });

  it.each(['Server_Error', 'a'.repeat(65), 'x y', 'a"b'])('hides a non-code error value %j', (value) => {
    expect(() => passport.parseCallback(errorCallback(value), 's'))
      .toThrow(expect.objectContaining({ code: 'service_error', serviceError: undefined }));
  });

  it('throws service_error for any other error value', () => {
    try {
      passport.parseCallback(errorCallback('temporarily_unavailable'), 's');
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: 'service_error', serviceError: 'temporarily_unavailable' });
    }
  });

  it('verifies the state before reporting a cancel', () => {
    expectCode(() => passport.parseCallback(errorCallback('access_denied', 'forged'), 's'), 'state_mismatch');
    expectCode(() => passport.parseCallback(errorCallback('access_denied'), ''), 'missing_state');
  });

  it('treats an error as authoritative even if account fields are present', () => {
    expectCode(() => passport.parseCallback(callback({ error: 'access_denied' }), 's'), 'access_denied');
  });

  it('treats an empty error value as an error', () => {
    expectCode(() => passport.parseCallback(callback({ error: '' }), 's'), 'service_error');
  });

  it('reserves "error" as a callback parameter name', () => {
    expectCode(() => new AtPassport({ callbackUrl, requiredParams: ['error'] }), 'reserved_param');
    // @ts-expect-error reserved key
    expectCode(() => passport.generateAuthUrl({ error: 'x' }), 'reserved_param');
  });
});

describe('parseCallback: input forms', () => {
  it('accepts a Fetch API Request', () => {
    expect(passport.parseCallback(new Request(callback()), 's').did).toBe('did:plc:abc123');
  });

  it('accepts any object with an absolute url (Next.js, Hono, ...)', () => {
    expect(passport.parseCallback({ url: callback() }, 's').did).toBe('did:plc:abc123');
  });

  it.each([
    ['a relative path (e.g. Express req.url)', '/callback?atpstate=s'],
    ['an empty string', ''],
  ])('throws invalid_callback for %s', (_label, input) => {
    expectCode(() => passport.parseCallback(input, 's'), 'invalid_callback');
    expectCode(() => passport.parseCallback({ url: input }, 's'), 'invalid_callback');
  });

  it('throws invalid_callback for null/undefined from untyped JavaScript', () => {
    expectCode(() => passport.parseCallback(null as unknown as string, 's'), 'invalid_callback');
    expectCode(() => passport.parseCallback(undefined as unknown as string, 's'), 'invalid_callback');
  });
});
