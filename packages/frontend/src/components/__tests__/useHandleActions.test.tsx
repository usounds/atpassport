// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { moveAssociation, refreshAssociation, removeAssociation } from '@/lib/actions';
import { useHandleActions } from '../useHandleActions';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/actions', () => ({
  moveAssociation: vi.fn(),
  removeAssociation: vi.fn(),
  refreshAssociation: vi.fn(),
}));

it('blocks overlapping changes and allows retry after a rejected move', async () => {
  vi.mocked(moveAssociation).mockRejectedValueOnce(new Error('conflict'));
  const { result } = renderHook(useHandleActions);
  await act(async () => {
    await Promise.all([
      result.current.handleMove('did:plc:a', 'down'),
      result.current.handleDelete('did:plc:a', false),
    ]);
  });
  expect(removeAssociation).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith('update_failed');
  expect(result.current.pending).toBe(false);

  vi.mocked(moveAssociation).mockResolvedValueOnce(true);
  await act(() => result.current.handleMove('did:plc:a', 'down'));
  expect(moveAssociation).toHaveBeenCalledTimes(2);
  expect(toast.error).toHaveBeenCalledTimes(1);
});

it('handles refresh and last-handle deletion with navigator.login status update', async () => {
  vi.mocked(refreshAssociation).mockResolvedValueOnce(true);
  vi.mocked(removeAssociation).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const setStatus = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'login', { value: { setStatus }, configurable: true });

  const { result } = renderHook(useHandleActions);
  await act(() => result.current.handleRefresh('did:plc:a'));
  expect(refreshAssociation).toHaveBeenCalledWith('did:plc:a');

  await act(() => result.current.handleDelete('did:plc:a', true));
  expect(setStatus).toHaveBeenCalledWith('logged-out');

  await act(() => result.current.handleDelete('did:plc:a', true));
  expect(toast.error).toHaveBeenCalledWith('update_failed');
});
