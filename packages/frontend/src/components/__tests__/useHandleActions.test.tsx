// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { notifications } from '@mantine/notifications';
import { moveAssociation, removeAssociation } from '@/lib/actions';
import { useHandleActions } from '../useHandleActions';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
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
  expect(notifications.show).toHaveBeenCalledWith({ color: 'red', message: 'update_failed' });
  expect(result.current.pending).toBe(false);

  vi.mocked(moveAssociation).mockResolvedValueOnce(true);
  await act(() => result.current.handleMove('did:plc:a', 'down'));
  expect(moveAssociation).toHaveBeenCalledTimes(2);
  expect(notifications.show).toHaveBeenCalledTimes(1);
});
