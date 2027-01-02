// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test/utils';
import { ShareModal } from '../ShareModal';
import { ShareSection } from '../ShareSection';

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
      copyUrl: 'Copy URL',
      shareUrl: 'Share URL',
      copied: 'Copied!',
      scanInstruction: 'Scan this with your smartphone camera.',
      filter_close: 'Close',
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

    expect(await screen.findByRole('dialog', { name: 'Share with Other Devices' })).toBeInTheDocument();
    await screen.findByText('Please try again.');
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Generate Share Link' }));
    await screen.findByRole('button', { name: 'Share URL' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('shows the loading state while generating a token', async () => {
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(() => {}));
    render(<ShareModal opened onClose={vi.fn()} />);

    expect(await screen.findByText('Generate Share Link...')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Share with Other Devices' })).toBeInTheDocument();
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

  it('announces a successful clipboard copy with a status message', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<ShareModal opened onClose={vi.fn()} />);

    const shareButton = await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(shareButton);

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('http://localhost:3000/en/share/share-token')
    );
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied!'));
  });

  it('runs fallback copy inside the dialog and restores focus to the share button', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    let textareaInsideDialog = false;
    const execCommand = vi.fn(() => {
      const textarea = document.querySelector('textarea');
      const dialog = screen.getByRole('dialog');
      textareaInsideDialog = Boolean(textarea && dialog.contains(textarea));
      return true;
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<ShareModal opened onClose={vi.fn()} />);
    const shareButton = await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(shareButton);

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'));
    expect(textareaInsideDialog).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Share URL' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied!'));
    await waitFor(() => expect(shareButton).toHaveFocus());
    errSpy.mockRestore();
  });

  it('shows a manually copyable URL and status when both copy methods fail', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const execCommand = vi.fn(() => false);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<ShareModal opened onClose={vi.fn()} />);
    const shareButton = await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(shareButton);

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'));
    const manualUrl = await screen.findByRole('textbox', { name: 'Share URL' });
    expect(manualUrl).toHaveValue('http://localhost:3000/en/share/share-token');
    expect(manualUrl).toHaveAttribute('readonly');
    expect(manualUrl).toHaveClass(
      'focus-visible:outline-none',
      'focus-visible:ring-2',
      'focus-visible:ring-ring',
      'focus-visible:ring-offset-2',
      'focus-visible:ring-offset-background'
    );
    expect(screen.getByRole('status')).toHaveTextContent('Copy URL');
    await waitFor(() => expect(shareButton).toHaveFocus());
    errSpy.mockRestore();
  });

  it('closes the dialog via the close button', async () => {
    const onClose = vi.fn();
    render(<ShareModal opened onClose={onClose} />);

    await screen.findByRole('button', { name: 'Share URL' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('returns focus to the share trigger when the dialog closes', async () => {
    render(<ShareSection />);
    const trigger = screen.getByRole('button', { name: 'Share with Other Devices' });
    fireEvent.click(trigger);

    await screen.findByRole('dialog', { name: 'Share with Other Devices' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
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
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 500 }));
    rerender(<ShareModal opened onClose={vi.fn()} />);
    await screen.findByText('generateFailed');
    errSpy.mockRestore();
  });
});
