// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getExpressDelayMs, scheduleCallbackRedirect } from '../callback-redirect';

describe('callback-redirect', () => {
  const replaceMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: { replace: replaceMock },
      configurable: true,
    });
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn().mockReturnValue({ matches: true }),
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns delay ms for normal and long express delays', () => {
    expect(getExpressDelayMs('normal')).toBe(2000);
    expect(getExpressDelayMs('long')).toBe(4000);
    expect(getExpressDelayMs(null)).toBe(2000);
  });

  it('delays redirect when motion is allowed and cancels on cleanup', () => {
    const identity = { handle: 'alice.bsky.social', did: 'did:plc:1', pdsUrl: 'https://bsky.social' };
    const cancel = scheduleCallbackRedirect('https://app.example/cb', identity, 'state-1', { delayMs: 2000 });

    expect(replaceMock).not.toHaveBeenCalled();
    cancel();
    vi.advanceTimersByTime(3000);
    expect(replaceMock).not.toHaveBeenCalled();

    scheduleCallbackRedirect('https://app.example/cb', identity, 'state-1', { delayMs: 2000 });
    vi.advanceTimersByTime(2000);
    expect(replaceMock).toHaveBeenCalledWith(expect.stringContaining('https://app.example/cb'));
  });

  it('redirects immediately when reduced motion is preferred unless alwaysWait is set', () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
    const identity = { handle: 'alice.bsky.social', did: 'did:plc:1', pdsUrl: 'https://bsky.social' };

    scheduleCallbackRedirect('https://app.example/cb', identity, undefined);
    expect(replaceMock).toHaveBeenCalledTimes(1);

    replaceMock.mockClear();
    scheduleCallbackRedirect('https://app.example/cb', identity, undefined, { delayMs: 1000, alwaysWait: true });
    expect(replaceMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(replaceMock).toHaveBeenCalledTimes(1);
  });

  it('logs error on invalid callback URL', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const identity = { handle: 'alice.bsky.social', did: 'did:plc:1', pdsUrl: 'https://bsky.social' };
    scheduleCallbackRedirect('not-a-url', identity, undefined);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
