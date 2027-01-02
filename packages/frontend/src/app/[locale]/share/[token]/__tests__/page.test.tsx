// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Suspense } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ShareSyncPage from '../page';
import { checkShareTokenValidity, syncWithToken } from '@/lib/actions';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

vi.mock('@/lib/actions', () => ({
  checkShareTokenValidity: vi.fn(),
  syncWithToken: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderPage(locale: string, token: string) {
  await act(async () => {
    render(
      <Suspense fallback={<div>loading</div>}>
        <ShareSyncPage params={Promise.resolve({ locale, token })} />
      </Suspense>,
    );
  });
}

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

describe('ShareSyncPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    consoleErrorSpy.mockRestore();
  });

  it('validates token, confirms sync, and redirects to handles', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
    vi.mocked(syncWithToken).mockResolvedValueOnce({ success: true });

    await renderPage('en', 'tok-1');

    expect(checkShareTokenValidity).toHaveBeenCalledWith('tok-1');
    expect(checkShareTokenValidity).toHaveBeenCalledTimes(1);
    expect(syncWithToken).not.toHaveBeenCalled();

    const note = await screen.findByRole('note');
    expect(screen.getByRole('heading', { level: 1, name: 'confirmTitle' })).toBeInTheDocument();
    expect(note).toHaveTextContent('singleUse');
    expect(note).toHaveTextContent('confirmDescription');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-atomic', 'true');
    expect(status).toBeEmptyDOMElement();

    const syncButton = screen.getByRole('button', { name: 'syncButton' });
    const handlesButton = screen.getByRole('button', { name: 'open_handles' });
    expect(syncButton).toHaveAttribute('type', 'button');
    expect(syncButton).not.toHaveAttribute('aria-busy');
    expect(handlesButton).toHaveAttribute('type', 'button');

    const descriptionId = syncButton.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(descriptionId!)).toHaveTextContent('confirmDescription');

    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(syncButton);
      });

      expect(syncWithToken).toHaveBeenCalledWith('tok-1');
      expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('synced');
      expect(screen.queryByRole('button', { name: 'syncButton' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'open_handles' })).not.toBeInTheDocument();
      expect(screen.queryByRole('note')).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(replaceMock).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(replaceMock).toHaveBeenCalledTimes(1);
      expect(replaceMock).toHaveBeenCalledWith('/en/handles');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows validating status without actions until the token check resolves', async () => {
    const validity = deferred<boolean>();
    vi.mocked(checkShareTokenValidity).mockReturnValueOnce(validity.promise);

    await renderPage('en', 'tok-wait');

    expect(checkShareTokenValidity).toHaveBeenCalledWith('tok-wait');
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('title');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(syncWithToken).not.toHaveBeenCalled();

    await act(async () => {
      validity.resolve(true);
    });

    expect(await screen.findByRole('button', { name: 'syncButton' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(syncWithToken).not.toHaveBeenCalled();
  });

  it('keeps labels, disables actions, and marks the sync button busy while syncing', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
    const syncResult = deferred<{ success: boolean; error?: string }>();
    vi.mocked(syncWithToken).mockReturnValueOnce(syncResult.promise);

    await renderPage('en', 'tok-sync');

    const syncButton = await screen.findByRole('button', { name: 'syncButton' });
    expect(screen.getByRole('button', { name: 'open_handles' })).toBeEnabled();

    await act(async () => {
      fireEvent.click(syncButton);
    });

    expect(syncWithToken).toHaveBeenCalledTimes(1);
    expect(syncWithToken).toHaveBeenCalledWith('tok-sync');
    expect(screen.getByRole('heading', { level: 1, name: 'confirmTitle' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    const busyButton = screen.getByRole('button', { name: 'syncButton' });
    const handlesButton = screen.getByRole('button', { name: 'open_handles' });
    expect(busyButton).toHaveTextContent('syncButton');
    expect(busyButton).toBeDisabled();
    expect(busyButton).toHaveAttribute('aria-busy', 'true');
    expect(handlesButton).toBeDisabled();

    fireEvent.click(busyButton);
    fireEvent.click(handlesButton);
    expect(syncWithToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).not.toHaveBeenCalled();

    await act(async () => {
      syncResult.resolve({ success: true });
    });

    expect(screen.getByRole('status')).toHaveTextContent('synced');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the invalid-link state when checkShareTokenValidity returns false', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(false);

    await renderPage('ja', 'bad');

    expect(checkShareTokenValidity).toHaveBeenCalledWith('bad');
    const alert = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(alert).toHaveTextContent('invalidTokenDescription');
    expect(screen.getByRole('heading', { level: 1, name: 'invalidTokenTitle' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'syncButton' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'retry' })).not.toBeInTheDocument();
    expect(syncWithToken).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    const handlesButton = screen.getByRole('button', { name: 'open_handles' });
    expect(handlesButton).toHaveAttribute('type', 'button');
    fireEvent.click(handlesButton);
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/ja/handles');
  });

  it('shows the invalid-link state when sync returns invalid_token', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
    vi.mocked(syncWithToken).mockResolvedValueOnce({ success: false, error: 'invalid_token' });

    await renderPage('ja', 'tok-used');

    fireEvent.click(await screen.findByRole('button', { name: 'syncButton' }));

    const alert = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(alert).toHaveTextContent('invalidTokenDescription');
    expect(screen.getByRole('heading', { level: 1, name: 'invalidTokenTitle' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'syncButton' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'retry' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'open_handles' }));
    expect(replaceMock).toHaveBeenCalledWith('/ja/handles');
  });

  it.each([
    {
      name: 'when token validation rejects',
      needsSyncClick: false,
      setup: () => {
        vi.mocked(checkShareTokenValidity).mockRejectedValueOnce(new Error('network'));
      },
    },
    {
      name: 'when sync returns an error response',
      needsSyncClick: true,
      setup: () => {
        vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
        vi.mocked(syncWithToken).mockResolvedValueOnce({ success: false, error: 'rate_limited' });
      },
    },
    {
      name: 'when sync returns unknown_error',
      needsSyncClick: true,
      setup: () => {
        vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
        vi.mocked(syncWithToken).mockResolvedValueOnce({ success: false, error: 'unknown_error' });
      },
    },
    {
      name: 'when sync rejects',
      needsSyncClick: true,
      setup: () => {
        vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
        vi.mocked(syncWithToken).mockRejectedValueOnce(new Error('boom'));
      },
    },
  ])('shows the generic error state $name', async ({ needsSyncClick, setup }) => {
    setup();

    await renderPage('en', 'tok-error');

    if (needsSyncClick) {
      fireEvent.click(await screen.findByRole('button', { name: 'syncButton' }));
    }

    const alert = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(alert).toHaveTextContent('error_message');
    expect(alert).not.toHaveTextContent('error_title');
    expect(alert).not.toHaveAttribute('aria-live');
    expect(screen.getByRole('heading', { level: 1, name: 'error_title' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: 'retry' });
    const handlesButton = screen.getByRole('button', { name: 'open_handles' });
    expect(retryButton).toHaveAttribute('type', 'button');
    expect(retryButton).toBeEnabled();
    expect(handlesButton).toHaveAttribute('type', 'button');
    expect(handlesButton).toBeEnabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    expect(replaceMock).not.toHaveBeenCalled();
    vi.useFakeTimers();
    try {
      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(replaceMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
