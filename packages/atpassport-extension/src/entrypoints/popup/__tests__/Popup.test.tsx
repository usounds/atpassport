import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { Popup } from '../Popup';

const mockFetchAccounts = vi.fn();
const mockApplyHandle = vi.fn();

// Mock HandleManager
vi.mock('@/lib/HandleManager', () => {
  return {
    HandleManager: class {
      fetchAccounts = mockFetchAccounts;
      fetchHandles = mockFetchAccounts;
      applyHandle = mockApplyHandle;
    },
  };
});

describe('Popup', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    vi.spyOn(window, 'close').mockImplementation(() => {});
    vi.clearAllMocks();
    mockFetchAccounts.mockResolvedValue([
      { handle: 'user1.test' },
      { handle: 'user2.test' }
    ]);
    mockApplyHandle.mockResolvedValue('filledSuccess');
    
    vi.stubGlobal('fetch', vi.fn());
  });

  const waitForLoadingToFinish = async () => {
    await waitFor(() => {
      expect(screen.queryByText('processing')).toBeNull();
    }, { timeout: 3000 });
  };

  it('should render display name and avatar if provided', async () => {
    mockFetchAccounts.mockResolvedValue([
      {
        handle: 'charlie.test',
        displayName: 'Charlie Brown',
        avatar: 'https://example.com/charlie.png',
      },
    ]);

    render(<Popup />);
    await waitForLoadingToFinish();

    expect(screen.getByText('Charlie Brown')).toBeDefined();
    expect(screen.getByText('@charlie.test')).toBeDefined();
  });

  it('should not open site or change color if error is not loginRequired and allow retry', async () => {
    mockFetchAccounts.mockRejectedValueOnce(new Error('networkError'));

    render(<Popup />);
    await waitForLoadingToFinish();

    const errorBox = screen.getByText('networkError').closest('.error-box')!;
    fireEvent.click(errorBox);
    expect(chrome.tabs.create).not.toHaveBeenCalled();

    // Clicking retry button should refetch
    mockFetchAccounts.mockResolvedValueOnce([{ handle: 'retried.user' }]);
    const retryBtn = screen.getByText('retry');
    fireEvent.click(retryBtn);

    await waitForLoadingToFinish();
    expect(screen.getByText('@retried.user')).toBeDefined();
  });

  it('should open site when clicking loginRequired error', async () => {
    mockFetchAccounts.mockRejectedValue(new Error('loginRequired'));

    render(<Popup />);
    await waitForLoadingToFinish();

    const errorBox = screen.getByRole('button', { name: 'loginRequired' });
    expect(screen.queryByText('retry')).toBeNull();

    fireEvent.click(errorBox);
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://atpassport.net/handles?register=1' });
  });

  it.each(['copiedFallback', 'copiedIncompatible'])('closes only after %s resolves', async key => {
    const copy = Promise.withResolvers<string>();
    mockApplyHandle.mockReturnValueOnce(copy.promise);
    render(<Popup />);
    await waitForLoadingToFinish();
    fireEvent.click(screen.getByText('@user1.test'));
    expect(window.close).not.toHaveBeenCalled();
    vi.useFakeTimers();
    try {
      await act(async () => { copy.resolve(key); });
      expect(screen.getByRole('status').textContent).toContain(key);
      vi.advanceTimersByTime(499);
      expect(window.close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(window.close).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the success message visible for autofill', async () => {
    render(<Popup />);
    await waitForLoadingToFinish();
    fireEvent.click(screen.getByText('@user1.test'));
    await screen.findByText('filledSuccess');
    expect(window.close).not.toHaveBeenCalled();
  });

  it('should handle applyHandle throwing an exception', async () => {
    mockFetchAccounts.mockResolvedValue([{ handle: 'alice.test' }]);
    mockApplyHandle.mockRejectedValue(new Error('Internal error'));

    render(<Popup />);
    await waitForLoadingToFinish();

    fireEvent.click(screen.getByText('@alice.test'));
    
    await waitFor(() => {
      expect(screen.getByText('copyFailed')).toBeDefined();
      expect(window.close).not.toHaveBeenCalled();
    });
  });

  it('should handle generic errors in fetchHandles', async () => {
    mockFetchAccounts.mockRejectedValue('String error');

    render(<Popup />);
    await waitForLoadingToFinish();

    expect(screen.getByText('String error')).toBeDefined();
  });

  it('should show empty state when no handles are returned', async () => {
    mockFetchAccounts.mockResolvedValue([]);

    render(<Popup />);
    await waitForLoadingToFinish();

    expect(screen.getByText('noHandles')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'loginRequired' }));
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://atpassport.net/handles?register=1' });
  });

  it('should cover logo click and hover', async () => {
    render(<Popup />);
    await waitForLoadingToFinish();

    const logoDiv = screen.getByTitle('Go to atpassport.net');
    fireEvent.mouseOver(logoDiv);
    fireEvent.mouseOut(logoDiv);
    
    fireEvent.click(logoDiv);
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://atpassport.net' });
  });

  it('should cover footer note click', async () => {
    render(<Popup />);
    await waitForLoadingToFinish();

    fireEvent.click(screen.getByText('footerNote'));
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://atpassport.net/handles' });
  });

  it('formats all error codes, retries on failure, and hides broken avatars', async () => {
    for (const err of [
      new Error('networkError'),
      new Error('rateLimited'),
      new Error('invalidResponse'),
      new Error('serverError_502'),
      new Error('httpError_403'),
      'plain string error',
    ]) {
      mockFetchAccounts.mockRejectedValueOnce(err);
      const { unmount } = render(<Popup />);
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
      unmount();
    }

    // Retry succeeds after an initial error
    mockFetchAccounts
      .mockRejectedValueOnce(new Error('networkError'))
      .mockResolvedValueOnce([{ handle: 'alice.bsky.social', avatar: 'https://bad/avatar.png' }]);
    render(<Popup />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));

    const handleBtn = await screen.findByTitle('@alice.bsky.social');
    const img = handleBtn.querySelector('img')!;
    fireEvent.error(img);
    expect(img).toHaveAttribute('hidden');
  });
});
