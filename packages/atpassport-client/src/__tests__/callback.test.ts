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

describe('parseCallback: pdsurl', () => {
  it.each([
    'https://pds.example',
    'https://pds.example:8443/path',
    'http://localhost:2583',
    'http://127.0.0.1:2583',
    'http://[::1]:2583',
    'http://pds.localhost',
  ])('accepts %s', (pdsurl) => {
    expect(passport.parseCallback(callback({ pdsurl }), 's').pdsUrl).toBe(pdsurl);
  });

  it.each([
    'http://pds.example',
    'http://localhost.evil.test',
    'http://127.0.0.1.evil.test',
    'ftp://pds.example',
    'data:text/html,hi',
    'javascript:alert(1)',
    '/relative',
    '',
  ])('rejects %j', (pdsurl) => {
    expectCode(() => passport.parseCallback(callback({ pdsurl }), 's'), 'invalid_callback');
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
