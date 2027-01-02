import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  AtPassport,
  AtPassportError,
  AtPassportUI,
  fillInputValue,
  isHandleAssistSupported,
  parseHandleAssistToken,
  requestHandleAssist,
} from '../index';

describe('AtPassport', () => {
  const baseUrl = 'https://passport.atproto.com';
  const callbackUrl = 'https://app.com/callback';

  beforeEach(() => {
    // Polyfill crypto.randomUUID for vitest environment
    if (typeof crypto === 'undefined' || typeof (crypto as (typeof crypto & { randomUUID: unknown })).randomUUID !== 'function') {
      const g = globalThis as unknown as { crypto: { randomUUID: () => string } };
      if (!g.crypto) g.crypto = { randomUUID: () => '' };
      g.crypto.randomUUID = () => 'test-uuid-1234';
    }

    // Mock window
    vi.stubGlobal('window', {
      screenX: 0,
      screenY: 0,
      outerWidth: 1024,
      outerHeight: 768,
      open: vi.fn().mockReturnValue({ closed: false }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      location: { origin: 'https://app.com' },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('generates correct auth URL and state (no lang)', () => {
    const passport = new AtPassport({ baseUrl, callbackUrl });
    const { url, atpstate } = passport.generateAuthUrl({ theme: 'dark' });

    const parsed = new URL(url);
    expect(parsed.origin).toBe(baseUrl);
    expect(parsed.pathname).toBe('/authentication');
    expect(atpstate).toMatch(/^atpstate-/);
    expect(parsed.searchParams.get('atpstate')).toBe(atpstate);
    
    const innerCallback = new URL(parsed.searchParams.get('callback')!);
    expect(innerCallback.origin).toBe('https://app.com');
    expect(innerCallback.searchParams.get('theme')).toBe('dark');
  });

  it('falls back to getRandomValues when randomUUID is unavailable', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint8Array) => {
        array.set([
          0x00, 0x11, 0x22, 0x33,
          0x44, 0x55,
          0x66, 0x77,
          0x88, 0x99,
          0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff,
        ]);
        return array;
      },
    });

    const passport = new AtPassport({ baseUrl, callbackUrl });
    const { url, atpstate } = passport.generateAuthUrl();

    expect(atpstate).toBe('atpstate-00112233-4455-4677-8899-aabbccddeeff');
    expect(new URL(url).searchParams.get('atpstate')).toBe(atpstate);
  });

  it('generates correct add URL', () => {
    const passport = new AtPassport({ baseUrl, callbackUrl, lang: 'ja' });
    const { url, atpstate } = passport.generateAddUrl('bob.bsky.social', { mode: 'fast' });

    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/ja/add');
    expect(parsed.searchParams.get('handle')).toBe('bob.bsky.social');
    expect(atpstate).toMatch(/^atpstate-/);
    
    const innerCallback = new URL(parsed.searchParams.get('callback')!);
    expect(innerCallback.searchParams.get('mode')).toBe('fast');
  });

  it('enforces requiredParams in generateAuthUrl', () => {
    const passport = new AtPassport({
      callbackUrl,
      requiredParams: ['apiKey', 'userId'],
    });

    // @ts-expect-error userId is required at compile time
    expect(() => passport.generateAuthUrl({ apiKey: '123' }))
      .toThrow('Missing required custom parameters: userId');

    expect(() => passport.generateAuthUrl({ apiKey: '123', userId: ' ' }))
      .toThrow('Missing required custom parameters: userId');

    // @ts-expect-error customParams is required at compile time
    expect(() => passport.generateAuthUrl()).toThrow(
      expect.objectContaining({ name: 'AtPassportError', code: 'missing_params' })
    );
  });

  it('rejects reserved callback parameters in customParams', () => {
    const passport = new AtPassport({ baseUrl, callbackUrl });

    // @ts-expect-error reserved key
    expect(() => passport.generateAuthUrl({ handle: 'alice.bsky.social' }))
      .toThrow('Reserved callback parameters cannot be used in customParams: handle');

    // @ts-expect-error reserved key
    expect(() => passport.generateAddUrl('alice.bsky.social', { did: 'did:plc:123' }))
      .toThrow(expect.objectContaining({ code: 'reserved_param' }));
  });

  it('rejects reserved callback parameters in requiredParams', () => {
    expect(() => new AtPassport({
      callbackUrl,
      requiredParams: ['handle'],
    })).toThrow(expect.objectContaining({
      code: 'reserved_param',
      message: 'Reserved callback parameters cannot be used in requiredParams: handle',
    }));
  });

  it('rejects a relative callbackUrl', () => {
    expect(() => new AtPassport({ callbackUrl: '/callback' }))
      .toThrow(expect.objectContaining({ code: 'invalid_options' }));
  });

  describe('parseCallback', () => {
    const valid = 'username=Alice.Bsky.Social&did=did:plc:123&pdsurl=https://pds.example.com&atpstate=s';

    it('parses callback URL correctly and validates requiredParams', () => {
      const passport = new AtPassport({ callbackUrl, requiredParams: ['session'] });
      const result = passport.parseCallback(`${callbackUrl}?${valid}&session=abc`, 's');

      expect(result).toEqual({
        username: 'alice.bsky.social',
        handle: 'alice.bsky.social',
        did: 'did:plc:123',
        pdsUrl: 'https://pds.example.com',
        atpstate: 's',
        customParams: { session: 'abc' },
      });

      expect(() => passport.parseCallback(`${callbackUrl}?${valid}`, 's'))
        .toThrow(expect.objectContaining({ code: 'missing_params' }));
    });

    it('accepts a URL object', () => {
      const passport = new AtPassport({ callbackUrl });
      expect(passport.parseCallback(new URL(`${callbackUrl}?${valid}`), 's').did).toBe('did:plc:123');
    });

    it('accepts the legacy handle parameter from the add flow', () => {
      const passport = new AtPassport({ callbackUrl });
      const params = valid.replace('username=', 'handle=');
      expect(passport.parseCallback(`${callbackUrl}?${params}`, 's').username).toBe('alice.bsky.social');
    });

    it('prefers username over handle', () => {
      const passport = new AtPassport({ callbackUrl });
      const result = passport.parseCallback(`${callbackUrl}?${valid}&handle=old.example`, 's');
      expect(result.handle).toBe('alice.bsky.social');
      expect(result.customParams).toEqual({});
    });

    it('rejects mismatched callback origin and path', () => {
      const passport = new AtPassport({ callbackUrl });
      expect(() => passport.parseCallback(`https://app.com/wrong?${valid}`, 's'))
        .toThrow(expect.objectContaining({ code: 'callback_mismatch', message: expect.stringContaining('pathname mismatch') }));
      expect(() => passport.parseCallback(`https://evil.com/callback?${valid}`, 's'))
        .toThrow(expect.objectContaining({ code: 'callback_mismatch', message: expect.stringContaining('origin mismatch') }));
    });

    it('throws on CSRF state mismatch', () => {
      const passport = new AtPassport({ callbackUrl });
      expect(() => passport.parseCallback(`${callbackUrl}?${valid}`, 'wrong-state'))
        .toThrow(expect.objectContaining({ code: 'state_mismatch' }));
    });

    it('throws on missing atpstate in the URL', () => {
      const passport = new AtPassport({ callbackUrl });
      const params = valid.replace('&atpstate=s', '');
      expect(() => passport.parseCallback(`${callbackUrl}?${params}`, 's'))
        .toThrow(expect.objectContaining({ code: 'missing_state' }));
    });

    it.each([undefined, null, ''])('fails closed when expectedState is %s', (expected) => {
      const passport = new AtPassport({ callbackUrl });
      expect(() => passport.parseCallback(`${callbackUrl}?${valid}`, expected as unknown as string))
        .toThrow(expect.objectContaining({ code: 'missing_state' }));
    });

    it.each([
      ['missing username', valid.replace('username=Alice.Bsky.Social&', '')],
      ['invalid username', valid.replace('Alice.Bsky.Social', 'not%20a%20handle')],
      ['missing did', valid.replace('did=did:plc:123&', '')],
      ['invalid did', valid.replace('did:plc:123', 'nope')],
      ['missing pdsurl', valid.replace('pdsurl=https://pds.example.com&', '')],
      ['non-https pdsurl', valid.replace('https://pds.example.com', 'http://pds.example.com')],
      ['javascript pdsurl', valid.replace('https://pds.example.com', 'javascript:alert(1)')],
    ])('rejects a callback with %s', (_label, params) => {
      const passport = new AtPassport({ callbackUrl });
      expect(() => passport.parseCallback(`${callbackUrl}?${params}`, 's'))
        .toThrow(expect.objectContaining({ code: 'invalid_callback' }));
    });

    it('allows a loopback http pdsurl for local development', () => {
      const passport = new AtPassport({ callbackUrl: 'http://localhost:3000/callback' });
      const params = valid.replace('https://pds.example.com', 'http://localhost:2583');
      expect(passport.parseCallback(`http://localhost:3000/callback?${params}`, 's').pdsUrl).toBe('http://localhost:2583');
    });
  });

  it('exposes AtPassportError for instanceof checks', () => {
    const passport = new AtPassport({ callbackUrl });
    try {
      passport.parseCallback(`${callbackUrl}?atpstate=a`, 'b');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AtPassportError);
      expect(error).toBeInstanceOf(Error);
    }
  });

  describe('FedCM handle assist', () => {
    const validToken = JSON.stringify({
      v: 1,
      did: 'did:plc:123',
      username: 'Alice.Bsky.Social',
    });

    it('parses and normalizes a valid handle assist token', () => {
      expect(parseHandleAssistToken(validToken)).toEqual({
        did: 'did:plc:123',
        username: 'alice.bsky.social',
        token: validToken,
      });
    });

    it.each([
      '',
      'not-json',
      JSON.stringify({ v: 2, did: 'did:plc:123', username: 'alice.bsky.social' }),
      JSON.stringify({ v: 1, did: 'not-a-did', username: 'alice.bsky.social' }),
      JSON.stringify({ v: 1, did: 'did:plc:123', username: 'not a handle' }),
    ])('rejects an invalid handle assist token', (token) => {
      expect(() => parseHandleAssistToken(token)).toThrow(
        expect.objectContaining({ code: 'invalid_token', message: 'Invalid atpassport handle assist token.' })
      );
    });

    it('updates a native input and dispatches bubbling events', () => {
      const input = document.createElement('input');
      document.body.appendChild(input);
      const inputListener = vi.fn();
      const changeListener = vi.fn();
      input.addEventListener('input', inputListener);
      input.addEventListener('change', changeListener);

      fillInputValue(input, 'alice.bsky.social');

      expect(input.value).toBe('alice.bsky.social');
      expect(inputListener).toHaveBeenCalledOnce();
      expect(changeListener).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(input);
      input.remove();
    });

    it('reports whether FedCM handle assist is available', () => {
      expect(isHandleAssistSupported()).toBe(false);

      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get: vi.fn() } });

      expect(isHandleAssistSupported()).toBe(true);
    });

    it('treats a Permissions Policy rejection as unsupported', () => {
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get: vi.fn() } });
      Object.defineProperty(document, 'permissionsPolicy', {
        configurable: true,
        value: { allowsFeature: vi.fn().mockReturnValue(false) },
      });

      expect(isHandleAssistSupported()).toBe(false);
      Reflect.deleteProperty(document, 'permissionsPolicy');
    });

    it('uses the explicit fallback when FedCM is unavailable', async () => {
      const fallback = vi.fn().mockResolvedValue(null);
      await expect(requestHandleAssist({ fallback })).resolves.toBeNull();
      expect(fallback).toHaveBeenCalledOnce();
    });

    it('requests an active FedCM credential and fills the target input', async () => {
      const get = vi.fn().mockResolvedValue({ token: validToken });
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get } });
      const input = document.createElement('input');

      await expect(requestHandleAssist({ targetInput: input })).resolves.toMatchObject({
        did: 'did:plc:123',
        username: 'alice.bsky.social',
      });
      expect(input.value).toBe('alice.bsky.social');
      expect(get).toHaveBeenCalledWith(expect.objectContaining({
        identity: expect.objectContaining({
          mode: 'active',
          providers: [expect.objectContaining({ fields: ['username', 'picture'] })],
        }),
      }));
    });

    it('configures FedCM through the AtPassport client instance', async () => {
      const get = vi.fn().mockResolvedValue({ token: validToken });
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get } });
      const passport = new AtPassport({
        baseUrl,
        callbackUrl,
        fedcm: { clientId: 'https://client.example' },
      });

      expect(passport.isHandleAssistSupported()).toBe(true);
      await expect(passport.requestHandleAssist()).resolves.toMatchObject({
        username: 'alice.bsky.social',
      });
      expect(get).toHaveBeenCalledWith(expect.objectContaining({
        identity: expect.objectContaining({
          providers: [expect.objectContaining({
            configURL: `${baseUrl}/fedcm/config.json`,
            clientId: 'https://client.example',
          })],
        }),
      }));
    });

    it('keeps instance handle assist disabled unless fedcm is configured', async () => {
      const passport = new AtPassport({ baseUrl, callbackUrl });
      expect(passport.isHandleAssistSupported()).toBe(false);
      await expect(passport.requestHandleAssist()).resolves.toBeNull();
    });

    it('does not open a fallback or alter the input after user dismissal', async () => {
      const dismissal = new DOMException('Dismissed', 'AbortError');
      const get = vi.fn().mockRejectedValue(dismissal);
      const fallback = vi.fn();
      const onError = vi.fn();
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get } });
      const input = document.createElement('input');
      input.value = 'unchanged.example';

      await expect(requestHandleAssist({ targetInput: input, fallback, onError })).resolves.toBeNull();
      expect(input.value).toBe('unchanged.example');
      expect(fallback).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(dismissal);
    });

    it('uses the explicit fallback when the active mode is unsupported', async () => {
      const get = vi.fn().mockRejectedValue(new DOMException('Unsupported', 'NotSupportedError'));
      const fallbackResult = {
        did: 'did:plc:fallback',
        username: 'fallback.example',
        token: JSON.stringify({ v: 1, did: 'did:plc:fallback', username: 'fallback.example' }),
      };
      const fallback = vi.fn().mockResolvedValue(fallbackResult);
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get } });

      await expect(requestHandleAssist({ fallback })).resolves.toEqual(fallbackResult);
      expect(fallback).toHaveBeenCalledOnce();
    });

    it('uses the explicit fallback on IdentityCredentialError', async () => {
      const get = vi.fn().mockRejectedValue(new DOMException('Failed', 'IdentityCredentialError'));
      const fallbackResult = {
        did: 'did:plc:fallback',
        username: 'fallback.example',
        token: JSON.stringify({ v: 1, did: 'did:plc:fallback', username: 'fallback.example' }),
      };
      const fallback = vi.fn().mockResolvedValue(fallbackResult);
      vi.stubGlobal('window', {
        IdentityCredential: class {},
        location: { origin: 'https://app.com' },
      });
      vi.stubGlobal('navigator', { credentials: { get } });

      await expect(requestHandleAssist({ fallback })).resolves.toEqual(fallbackResult);
      expect(fallback).toHaveBeenCalledOnce();
    });

    it('uses the explicit fallback when Permissions Policy blocks FedCM', async () => {
      const fallback = vi.fn().mockResolvedValue(null);
      Object.defineProperty(document, 'permissionsPolicy', {
        configurable: true,
        value: { allowsFeature: vi.fn().mockReturnValue(false) },
      });

      await expect(requestHandleAssist({ fallback })).resolves.toBeNull();
      expect(fallback).toHaveBeenCalledOnce();

      Reflect.deleteProperty(document, 'permissionsPolicy');
    });
  });

  it('exposes UI strings from the React-free root entry', () => {
    expect(AtPassportUI.en.title).toBe('Login with atpassport');
    expect(AtPassportUI.getIconSvg(32)).toContain('width="32"');
  });
});
