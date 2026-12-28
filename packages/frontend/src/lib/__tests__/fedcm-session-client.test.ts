import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('FedCM session client', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('checks matching sessions once without posting a migration', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ ready: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { ensureFedCmSession } = await import('../fedcm-session-client');
    expect(await Promise.all([ensureFedCmSession(), ensureFedCmSession()])).toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/fedcm/status', {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
    });
  });

  it.each([true, false])('verifies cookie acceptance after migration (%s)', async accepted => {
    const migration = Response.json({ ready: true });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ready: false }))
      .mockResolvedValueOnce(migration)
      .mockResolvedValueOnce(Response.json({ ready: accepted }));
    vi.stubGlobal('fetch', fetchMock);
    const { ensureFedCmSession } = await import('../fedcm-session-client');
    await expect(ensureFedCmSession()).resolves.toBe(accepted);
    expect(migration.bodyUsed).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/fedcm/migrate', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/fedcm/status', '/api/fedcm/migrate', '/api/fedcm/status',
    ]);
  });

  it('does not migrate after a failed check and allows a later retry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ready: false }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ ready: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { ensureFedCmSession } = await import('../fedcm-session-client');
    await expect(ensureFedCmSession()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(ensureFedCmSession()).resolves.toBe(true);
  });
});
