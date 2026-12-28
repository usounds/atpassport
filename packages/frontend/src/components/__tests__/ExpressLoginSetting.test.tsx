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
        express_login_label: 'Express Pass',
        express_login_description: 'Skip handle selection when continuing to a verified app.',
        express_target_label: 'Target handle',
        express_delay_label: 'Redirect delay',
        express_delay_normal: 'Normal (2s)',
        express_delay_long: 'Long (4s)',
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

const singleHandle = [{ did: 'did:plc:one', handle: 'one.bsky.social' }];
const twoHandles = [
  { did: 'did:plc:one', handle: 'one.bsky.social' },
  { did: 'did:plc:two', handle: 'two.bsky.social' },
];

describe('ExpressLoginSetting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('hides target selector when there is only one handle and persists toggle + delay', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);

    render(<ExpressLoginSetting initialEnabled={false} handles={singleHandle} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).not.toBeChecked();
    expect(screen.queryByText('Redirect delay')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'normal',
      });
    });
    expect(toggle).toBeChecked();
    expect(screen.queryByLabelText('Target handle')).not.toBeInTheDocument();
    expect(screen.getByText('Redirect delay')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByText('Long (4s)'));
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'long',
      });
    });
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('shows target selector when 2+ handles exist and persists target change', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);

    render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    const selectInput = screen.getByLabelText('Target handle');
    expect(selectInput).toHaveValue('@one.bsky.social');

    await act(async () => {
      fireEvent.click(selectInput);
    });
    const option = await screen.findByRole('option', { name: '@two.bsky.social', hidden: true });
    await act(async () => {
      fireEvent.click(option);
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:two',
        delay: 'normal',
      });
    });
  });

  it('rolls back state and notifies when the action fails', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(false);

    render(<ExpressLoginSetting initialEnabled={true} handles={singleHandle} />);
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
