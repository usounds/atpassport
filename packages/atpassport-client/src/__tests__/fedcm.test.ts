import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AtPassport,
  AtPassportError,
  fillInputValue,
  isHandleAssistSupported,
  parseHandleAssistToken,
  requestHandleAssist,
} from '../index';

const validToken = JSON.stringify({ v: 1, did: 'did:plc:abc123', username: 'alice.bsky.social' });

function stubFedCm(get: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('window', { IdentityCredential: class {}, location: { origin: 'https://rp.example' } });
  vi.stubGlobal('navigator', { credentials: { get } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'permissionsPolicy');
  Reflect.deleteProperty(document, 'featurePolicy');
});

describe('parseHandleAssistToken', () => {
  it.each([
    ['a token over 2048 chars', JSON.stringify({ v: 1, did: 'did:plc:abc', username: 'a.example', pad: 'x'.repeat(2048) })],
    ['JSON null', 'null'],
    ['a JSON array', '[1]'],
    ['a JSON string', '"alice.bsky.social"'],
    ['a missing did', JSON.stringify({ v: 1, username: 'alice.bsky.social' })],
    ['a non-string username', JSON.stringify({ v: 1, did: 'did:plc:abc', username: 1 })],
    ['v as a string', JSON.stringify({ v: '1', did: 'did:plc:abc', username: 'alice.bsky.social' })],
  ])('rejects %s', (_label, token) => {
    expect(() => parseHandleAssistToken(token)).toThrow(expect.objectContaining({ code: 'invalid_token' }));
  });

  it('rejects a non-string argument from untyped JavaScript', () => {
    expect(() => parseHandleAssistToken(undefined as unknown as string))
      .toThrow(expect.objectContaining({ code: 'invalid_token' }));
  });

  it('ignores unknown fields for forward compatibility', () => {
    const token = JSON.stringify({ v: 1, did: 'did:plc:abc', username: 'alice.bsky.social', future: true });
    expect(parseHandleAssistToken(token).username).toBe('alice.bsky.social');
  });
});

describe('isHandleAssistSupported', () => {
  it('falls back to the legacy featurePolicy API', () => {
    stubFedCm(vi.fn());
    Object.defineProperty(document, 'featurePolicy', {
      configurable: true,
      value: { allowsFeature: vi.fn().mockReturnValue(false) },
    });
    expect(isHandleAssistSupported()).toBe(false);
  });

  it('treats a throwing policy check as unsupported', () => {
    stubFedCm(vi.fn());
    Object.defineProperty(document, 'permissionsPolicy', {
      configurable: true,
      value: { allowsFeature: () => { throw new Error('boom'); } },
    });
    expect(isHandleAssistSupported()).toBe(false);
  });

  it('requires navigator.credentials.get', () => {
    vi.stubGlobal('window', { IdentityCredential: class {} });
    vi.stubGlobal('navigator', { credentials: {} });
    expect(isHandleAssistSupported()).toBe(false);
  });
});

describe('requestHandleAssist', () => {
  it('returns null without a fallback when FedCM is unavailable', async () => {
    await expect(requestHandleAssist()).resolves.toBeNull();
  });

  it('sends the default production configURL and the page origin as clientId', async () => {
    const get = vi.fn().mockResolvedValue({ token: validToken });
    stubFedCm(get);
    await requestHandleAssist();
    expect(get.mock.calls[0][0].identity.providers[0]).toMatchObject({
      configURL: 'https://atpassport.net/fedcm/config.json',
      clientId: 'https://rp.example',
    });
    expect(get.mock.calls[0][0].identity.context).toBe('use');
  });

  it.each([
    ['a null credential', null],
    ['a credential without a token', {}],
    ['a non-string token', { token: 42 }],
  ])('returns null for %s without calling the fallback', async (_label, credential) => {
    stubFedCm(vi.fn().mockResolvedValue(credential));
    const fallback = vi.fn();
    await expect(requestHandleAssist({ fallback })).resolves.toBeNull();
    expect(fallback).not.toHaveBeenCalled();
  });

  it('reports a malformed token through onError and does not fall back', async () => {
    stubFedCm(vi.fn().mockResolvedValue({ token: 'not-json' }));
    const fallback = vi.fn();
    const onError = vi.fn();
    const input = document.createElement('input');

    await expect(requestHandleAssist({ fallback, onError, targetInput: input })).resolves.toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.any(AtPassportError));
    expect(onError.mock.calls[0][0].code).toBe('invalid_token');
    expect(fallback).not.toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it.each([
    ['TypeError', new TypeError('bad request')],
    ['NetworkError', new DOMException('net', 'NetworkError')],
  ])('falls back on %s and still reports it', async (_label, error) => {
    stubFedCm(vi.fn().mockRejectedValue(error));
    const fallback = vi.fn().mockResolvedValue(null);
    const onError = vi.fn();
    await requestHandleAssist({ fallback, onError });
    expect(onError).toHaveBeenCalledWith(error);
    expect(fallback).toHaveBeenCalledOnce();
  });

  it('returns null on a fallback-worthy error when no fallback is given', async () => {
    stubFedCm(vi.fn().mockRejectedValue(new DOMException('x', 'NetworkError')));
    await expect(requestHandleAssist()).resolves.toBeNull();
  });

  it('does not fall back on an unknown error (e.g. a non-Error rejection)', async () => {
    stubFedCm(vi.fn().mockRejectedValue('weird'));
    const fallback = vi.fn();
    await expect(requestHandleAssist({ fallback })).resolves.toBeNull();
    expect(fallback).not.toHaveBeenCalled();
  });

  it('propagates an error thrown by the fallback itself', async () => {
    const fallback = vi.fn().mockRejectedValue(new Error('redirect failed'));
    await expect(requestHandleAssist({ fallback })).rejects.toThrow('redirect failed');
  });
});

describe('AtPassport#requestHandleAssist', () => {
  it('uses fedcm.configURL over baseUrl', async () => {
    const get = vi.fn().mockResolvedValue({ token: validToken });
    stubFedCm(get);
    const passport = new AtPassport({
      callbackUrl: 'https://rp.example/cb',
      baseUrl: 'https://ignored.example',
      fedcm: { configURL: 'https://idp.example/config.json' },
    });
    await passport.requestHandleAssist();
    expect(get.mock.calls[0][0].identity.providers[0].configURL).toBe('https://idp.example/config.json');
  });

  it('stays disabled with fedcm: false even when the browser supports it', async () => {
    const get = vi.fn();
    stubFedCm(get);
    const passport = new AtPassport({ callbackUrl: 'https://rp.example/cb', fedcm: false });
    expect(passport.isHandleAssistSupported()).toBe(false);
    await expect(passport.requestHandleAssist()).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('fillInputValue', () => {
  it('works for an input in a document without a window', () => {
    const doc = document.implementation.createHTMLDocument('');
    const input = doc.createElement('input');
    const onInput = vi.fn();
    input.addEventListener('input', onInput);

    fillInputValue(input, 'alice.bsky.social');

    expect(input.value).toBe('alice.bsky.social');
    expect(onInput).toHaveBeenCalledOnce();
  });

  it('bubbles input and change events to ancestors (React-style delegation)', () => {
    const form = document.createElement('form');
    const input = document.createElement('input');
    form.appendChild(input);
    document.body.appendChild(form);
    const seen: string[] = [];
    form.addEventListener('input', () => seen.push('input'));
    form.addEventListener('change', () => seen.push('change'));

    fillInputValue(input, 'alice.bsky.social');

    expect(seen).toEqual(['input', 'change']);
    form.remove();
  });
});
