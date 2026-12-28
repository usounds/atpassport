// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/utils';
import { ShareModal } from '../ShareModal';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useLocale: () => 'en',
    useTranslations: () => (key: string) => ({
      title: 'Share with Other Devices',
      description: 'Share this URL.',
      generate: 'Generate Share Link',
      expiryNotice: 'This link is valid for 5 minutes.',
      rateLimitExceeded: 'Please try again.',
      shareUrl: 'Share URL',
      copied: 'Copied!',
      scanInstruction: 'Scan this with your smartphone camera.',
    })[key] ?? key,
  };
});

describe('ShareModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 200,
      json: vi.fn().mockResolvedValue({ token: 'share-token' }),
    }));
  });

  it('waits for an explicit retry after a rate limit', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 429 }));
    render(<ShareModal opened onClose={vi.fn()} />);

    await screen.findByText('Please try again.');
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Generate Share Link' }));
    await screen.findByRole('button', { name: 'Share URL' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('opens the system share menu with the generated URL', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: share,
    });

    render(<ShareModal opened onClose={vi.fn()} />);

    const shareButton = await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(shareButton);

    await waitFor(() => {
      expect(share).toHaveBeenCalledWith({
        url: 'http://localhost:3000/en/share/share-token',
      });
    });
  });

  it('falls back to clipboard copy and handles server errors', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { rerender } = render(<ShareModal opened onClose={vi.fn()} />);
    const shareButton = await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(shareButton);

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'));

    // Close modal resets state; wait for reset timer before reopening with 500 failure
    rerender(<ShareModal opened={false} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('share-url')).not.toBeInTheDocument());
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 500 }));
    rerender(<ShareModal opened onClose={vi.fn()} />);
    await screen.findByText('generateFailed');
    errSpy.mockRestore();
  });
});
