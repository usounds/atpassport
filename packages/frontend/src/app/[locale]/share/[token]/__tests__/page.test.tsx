// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Suspense } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@/test/utils';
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

describe('ShareSyncPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates token, confirms sync, and redirects to handles', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
    vi.mocked(syncWithToken).mockResolvedValueOnce({ success: true });

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <ShareSyncPage params={Promise.resolve({ locale: 'en', token: 'tok-1' })} />
        </Suspense>,
      );
    });

    const syncButton = await screen.findByRole('button', { name: 'syncButton' });
    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(syncButton);
      });

      expect(syncWithToken).toHaveBeenCalledWith('tok-1');
      expect(screen.getByText('synced')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(replaceMock).toHaveBeenCalledWith('/en/handles');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows invalid token state when checkShareTokenValidity returns false', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(false);

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <ShareSyncPage params={Promise.resolve({ locale: 'ja', token: 'bad' })} />
        </Suspense>,
      );
    });

    await waitFor(() => {
      expect(screen.getByText('invalidTokenDescription')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'open_handles' }));
    expect(replaceMock).toHaveBeenCalledWith('/ja/handles');
  });

  it('shows error state when sync fails', async () => {
    vi.mocked(checkShareTokenValidity).mockResolvedValueOnce(true);
    vi.mocked(syncWithToken).mockResolvedValueOnce({ success: false, error: 'rate_limited' });

    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <ShareSyncPage params={Promise.resolve({ locale: 'en', token: 'tok-2' })} />
        </Suspense>,
      );
    });

    const syncButton = await screen.findByRole('button', { name: 'syncButton' });
    fireEvent.click(syncButton);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('error_message');
    });
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument();
  });
});
