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

  it('allows choosing the first handle when no target was saved', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);
    render(<ExpressLoginSetting initialEnabled handles={twoHandles} />);
    const input = screen.getByLabelText('Target handle');
    expect(input).toHaveValue('');
    fireEvent.click(input);
    fireEvent.click(await screen.findByRole('option', { name: '@one.bsky.social', hidden: true }));
    await waitFor(() => expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
      enabled: true, targetDid: 'did:plc:one', delay: 'normal',
    }));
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

  it('queues rapid updates sequentially and syncs when props change', async () => {
    let resolveFirst!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(true);

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    // Clicking already-selected delay should be a no-op
    fireEvent.click(screen.getByText('Normal (2s)'));
    expect(actions.updateExpressLoginAction).not.toHaveBeenCalled();

    // Trigger toggle off (in-flight), then toggle back on while in-flight (queued)
    const toggle = screen.getByRole('switch');
    fireEvent.click(toggle);
    fireEvent.click(toggle);

    await act(async () => {
      resolveFirst(true);
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledTimes(2);
    });

    // Prop updates should synchronize displayed state
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:two"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveValue('@two.bsky.social');
  });

  it('ignores stale intermediate props while a queued update is still saving', async () => {
    let resolveFirst!: (val: boolean) => void;
    let resolveSecond!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={false}
        initialTargetDid={null}
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    // Enable Express Pass (in-flight request #1)
    const container = screen.getByTestId('express-login-setting');
    expect(container).toHaveAttribute('aria-busy', 'false');
    fireEvent.click(screen.getByRole('switch'));
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Immediately pick @two.bsky.social (queued request #2)
    const input = screen.getByLabelText('Target handle');
    fireEvent.click(input);
    fireEvent.click(await screen.findByRole('option', { name: '@two.bsky.social', hidden: true }));
    expect(input).toHaveValue('@two.bsky.social');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Request #1 resolves and triggers revalidation with stale targetDid=did:plc:one
    await act(async () => {
      resolveFirst(true);
    });
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveValue('@two.bsky.social');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Once request #2 completes, saving ends and subsequent prop updates sync again
    await act(async () => {
      resolveSecond(true);
    });
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledTimes(2);
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveValue('@one.bsky.social');
  });
});
