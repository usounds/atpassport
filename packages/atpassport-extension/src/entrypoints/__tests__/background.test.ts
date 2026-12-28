import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchAccountsMock = vi.fn();

vi.mock('@/lib/HandleManager', () => ({
  HandleManager: class {
    fetchAccounts = fetchAccountsMock;
  },
}));

describe('background entrypoint', () => {
  let messageListener: (
    message: unknown,
    sender: unknown,
    sendResponse: (res: unknown) => void,
  ) => boolean | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();

    const addInstalledListener = vi.fn();
    const addMessageListener = vi.fn((fn) => {
      messageListener = fn;
    });

    vi.stubGlobal('defineBackground', (fn: () => void) => fn);
    vi.stubGlobal('chrome', {
      runtime: {
        onInstalled: { addListener: addInstalledListener },
      },
    });
    vi.stubGlobal('browser', {
      runtime: {
        onMessage: { addListener: addMessageListener },
      },
    });
    vi.stubGlobal('fetch', vi.fn());

    const mod = await import('../background');
    (mod.default as unknown as () => void)();
  });

  it('handles FETCH_ACCOUNTS success and failure', async () => {
    fetchAccountsMock.mockResolvedValueOnce([{ handle: 'alice.bsky.social', did: 'did:plc:1' }]);
    const send1 = vi.fn();
    expect(messageListener({ type: 'FETCH_ACCOUNTS' }, {}, send1)).toBe(true);
    await vi.waitFor(() => {
      expect(send1).toHaveBeenCalledWith({
        success: true,
        accounts: [{ handle: 'alice.bsky.social', did: 'did:plc:1' }],
      });
    });

    fetchAccountsMock.mockRejectedValueOnce(new Error('loginRequired'));
    const send2 = vi.fn();
    expect(messageListener({ type: 'FETCH_ACCOUNTS' }, {}, send2)).toBe(true);
    await vi.waitFor(() => {
      expect(send2).toHaveBeenCalledWith({ success: false, error: 'loginRequired' });
    });
  });

  it('handles VALIDATE_RP for missing origin, valid RP, and network error', async () => {
    const sendEmpty = vi.fn();
    expect(messageListener({ type: 'VALIDATE_RP', origin: '' }, {}, sendEmpty)).toBeUndefined();
    expect(sendEmpty).toHaveBeenCalledWith({ valid: false });

    vi.mocked(fetch).mockResolvedValueOnce({ ok: true } as Response);
    const sendOk = vi.fn();
    expect(messageListener({ type: 'VALIDATE_RP', origin: 'https://app.example' }, {}, sendOk)).toBe(true);
    await vi.waitFor(() => {
      expect(sendOk).toHaveBeenCalledWith({ valid: true });
    });

    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    const sendErr = vi.fn();
    expect(messageListener({ type: 'VALIDATE_RP', origin: 'https://app.example' }, {}, sendErr)).toBe(true);
    await vi.waitFor(() => {
      expect(sendErr).toHaveBeenCalledWith({ valid: false });
    });
  });
});
