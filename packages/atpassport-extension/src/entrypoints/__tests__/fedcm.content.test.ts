import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { showFedCmPrompt } from '@/lib/fedcm-prompt';

vi.mock('@/lib/fedcm-prompt', () => ({
  showFedCmPrompt: vi.fn(),
}));

describe('fedcm content script', () => {
  const sendMessage = vi.fn();
  const getURL = vi.fn((p: string) => `chrome-extension://id${p}`);

  let registeredHandler: EventListener | null = null;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    const origAdd = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
      if (type === 'atpassport-fedcm-request') {
        registeredHandler = listener as EventListener;
      }
      return origAdd(type, listener, opts);
    });
    vi.stubGlobal('defineContentScript', (cfg: { main: () => void }) => cfg);
    vi.stubGlobal('browser', {
      runtime: { sendMessage, getURL },
    });

    const mod = await import('../fedcm.content');
    (mod.default as unknown as { main: () => void }).main();
  });

  afterEach(() => {
    if (registeredHandler) {
      window.removeEventListener('atpassport-fedcm-request', registeredHandler);
      registeredHandler = null;
    }
    vi.restoreAllMocks();
  });

  const dispatchFedCmRequest = (requestId: string) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const listener = (e: Event) => {
        const raw = (e as CustomEvent).detail;
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed.requestId !== requestId) return;
        window.removeEventListener('atpassport-fedcm-response', listener);
        resolve(parsed);
      };
      window.addEventListener('atpassport-fedcm-response', listener);
      window.dispatchEvent(
        new CustomEvent('atpassport-fedcm-request', {
          detail: JSON.stringify({ requestId }),
        }),
      );
    });

  it('validates RP, fetches accounts, and returns selected credential token', async () => {
    sendMessage
      .mockResolvedValueOnce({ valid: true })
      .mockResolvedValueOnce({
        success: true,
        accounts: [{ handle: '@alice.bsky.social', did: 'did:plc:alice' }],
      });
    vi.mocked(showFedCmPrompt).mockImplementationOnce(({ onSelect }) => {
      onSelect({ handle: '@alice.bsky.social', did: 'did:plc:alice' });
      return () => {};
    });

    const response = await dispatchFedCmRequest('req-1');
    expect(response.token).toBe(JSON.stringify({ v: 1, did: 'did:plc:alice', username: 'alice.bsky.social' }));
  });

  it('returns AbortError when prompt is dismissed', async () => {
    sendMessage
      .mockResolvedValueOnce({ valid: true })
      .mockResolvedValueOnce({ success: true, accounts: [{ handle: 'alice.bsky.social' }] });
    vi.mocked(showFedCmPrompt).mockImplementationOnce(({ onDismiss }) => {
      onDismiss();
      return () => {};
    });

    const response = await dispatchFedCmRequest('req-dismiss');
    expect(response.error).toEqual(expect.objectContaining({ name: 'AbortError' }));
  });

  it('returns IdentityCredentialError when RP is invalid or no accounts exist', async () => {
    sendMessage.mockResolvedValueOnce({ valid: false });
    const invalidRp = await dispatchFedCmRequest('req-bad-rp');
    expect(invalidRp.error).toEqual(expect.objectContaining({ name: 'IdentityCredentialError' }));

    sendMessage.mockResolvedValueOnce({ valid: true }).mockResolvedValueOnce({ success: true, accounts: [] });
    const noAccounts = await dispatchFedCmRequest('req-no-acc');
    expect(noAccounts.error).toEqual(expect.objectContaining({ name: 'IdentityCredentialError' }));
  });
});
