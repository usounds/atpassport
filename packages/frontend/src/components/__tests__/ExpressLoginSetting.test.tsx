// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '../../test/utils';
import { ExpressLoginSetting } from '../ExpressLoginSetting';
import * as actions from '@/lib/actions';
import { notifications } from '@mantine/notifications';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => {
      const messages: Record<string, string> = {
        express_login_label: 'Express Login',
        express_login_description: 'Skip handle selection when you have only one handle.',
        update_failed: 'Could not save your changes.',
      };
      return messages[key] || key;
    },
  };
});

vi.mock('@/lib/actions', () => ({
  updateExpressLoginAction: vi.fn(),
}));

vi.mock('@mantine/notifications', () => ({
  notifications: {
    show: vi.fn(),
  },
}));

describe('ExpressLoginSetting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reflects initial state and persists toggle changes', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);

    render(<ExpressLoginSetting initialEnabled={false} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).not.toBeChecked();

    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith(true);
    });
    expect(toggle).toBeChecked();
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('rolls back state and notifies when the action fails', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(false);

    render(<ExpressLoginSetting initialEnabled={true} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeChecked();

    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ color: 'red' }));
    });
    expect(toggle).toBeChecked();
  });
});
