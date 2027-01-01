// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '../../test/utils';
import { ExpressLoginSetting } from '../ExpressLoginSetting';
import * as actions from '@/lib/actions';
import { toast } from 'sonner';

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

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
  },
}));

const singleHandle = [{ did: 'did:plc:one', handle: 'one.bsky.social' }];
const twoHandles = [
  { did: 'did:plc:one', handle: 'one.bsky.social' },
  { did: 'did:plc:two', handle: 'two.bsky.social' },
];
const threeHandles = [
  ...twoHandles,
  { did: 'did:plc:three', handle: 'three.bsky.social' },
];

describe('ExpressLoginSetting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => false);
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.releasePointerCapture = vi.fn();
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
    expect(screen.getByRole('radio', { name: 'Normal (2s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Long (4s)' }));
    });

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'long',
      });
    });
    expect(screen.getByRole('radio', { name: 'Long (4s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(toast.error).not.toHaveBeenCalled();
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

    const trigger = screen.getByLabelText('Target handle');
    expect(trigger).toHaveAttribute('role', 'combobox');
    expect(trigger).toHaveTextContent('@one.bsky.social');

    await act(async () => {
      fireEvent.click(trigger);
    });
    const option = await screen.findByRole('option', { name: '@two.bsky.social' });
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
    expect(trigger).toHaveTextContent('@two.bsky.social');
  });

  it('allows choosing the first handle when no target was saved', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);
    render(<ExpressLoginSetting initialEnabled handles={twoHandles} />);
    const trigger = screen.getByLabelText('Target handle');
    expect(trigger).toHaveTextContent('Target handle');
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('option', { name: '@one.bsky.social' }));
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'normal',
      });
    });
    expect(trigger).toHaveTextContent('@one.bsky.social');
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
      expect(toast.error).toHaveBeenCalledWith('Could not save your changes.');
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
    fireEvent.click(screen.getByRole('radio', { name: 'Normal (2s)' }));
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
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');
    expect(screen.getByRole('radio', { name: 'Long (4s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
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
    const trigger = screen.getByLabelText('Target handle');
    fireEvent.click(trigger);
    fireEvent.click(
      await screen.findByRole('option', { name: '@two.bsky.social' }),
    );
    expect(trigger).toHaveTextContent('@two.bsky.social');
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
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Once request #2 completes, saving ends and stale props are not re-applied
    await act(async () => {
      resolveSecond(true);
    });
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledTimes(2);
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');

    // Fresh props from revalidation keep the committed selection
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:two"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');
    expect(screen.getByRole('radio', { name: 'Long (4s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Later external prop updates still synchronize
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@one.bsky.social');
  });

  it('applies a server-complemented target confirmed while the final save is in flight', async () => {
    let resolveSave!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid={null}
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    const trigger = screen.getByLabelText('Target handle');
    expect(trigger).toHaveTextContent('Target handle');

    // Change delay while target is unset
    fireEvent.click(screen.getByRole('radio', { name: 'Long (4s)' }));

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: null,
        delay: 'long',
      });
    });

    const container = screen.getByTestId('express-login-setting');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Server complemented the unset target with the first handle and the
    // confirmed props arrive before the save promise resolves.
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(trigger).toHaveTextContent('Target handle');
    expect(container).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      resolveSave(true);
    });

    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@one.bsky.social');
    expect(screen.getByRole('radio', { name: 'Long (4s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('rolls back to the server-confirmed target when a queued save fails after the first save complemented it', async () => {
    let resolveFirst!: (val: boolean) => void;
    let resolveSecond!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid={null}
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    const container = screen.getByTestId('express-login-setting');
    const trigger = screen.getByLabelText('Target handle');
    expect(trigger).toHaveTextContent('Target handle');

    // Save the delay while the target is unset (request #1 in flight)
    fireEvent.click(screen.getByRole('radio', { name: 'Long (4s)' }));
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenNthCalledWith(1, {
        enabled: true,
        targetDid: null,
        delay: 'long',
      });
    });
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Pick another target before #1 completes (queued request #2)
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('option', { name: '@two.bsky.social' }));
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Request #1 succeeds and request #2 starts
    await act(async () => {
      resolveFirst(true);
    });
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenNthCalledWith(2, {
        enabled: true,
        targetDid: 'did:plc:two',
        delay: 'long',
      });
    });
    expect(container).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');

    // Server complemented the unset target from #1 with the first handle
    rerender(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="long"
        handles={twoHandles}
      />,
    );
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@two.bsky.social');
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Queued request #2 fails
    await act(async () => {
      resolveSecond(false);
    });

    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
      expect(toast.error).toHaveBeenCalledWith('Could not save your changes.');
    });
    expect(screen.getByLabelText('Target handle')).toHaveTextContent('@one.bsky.social');
    expect(screen.getByRole('radio', { name: 'Long (4s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('keeps server-confirmed OFF when the target handle is deleted while an in-flight save fails', async () => {
    let resolveSave!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    const container = screen.getByTestId('express-login-setting');
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeChecked();

    // Change the grace period; the save still targets did:plc:one (handle A).
    fireEvent.click(screen.getByRole('radio', { name: 'Long (4s)' }));
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'long',
      });
    });
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Handle A was deleted server-side, which also turned Express off. The
    // confirmed props arrive while the save referencing A is still in flight.
    rerender(
      <ExpressLoginSetting
        initialEnabled={false}
        initialTargetDid={null}
        initialDelay="normal"
        handles={[twoHandles[1]]}
      />,
    );
    expect(container).toHaveAttribute('aria-busy', 'true');

    // The save targeting the deleted handle is rejected.
    await act(async () => {
      resolveSave(false);
    });

    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
      expect(toast.error).toHaveBeenCalledWith('Could not save your changes.');
    });
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('keeps server-confirmed OFF when a save for another remaining handle fails after the previous target was deleted', async () => {
    let resolveSave!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={threeHandles}
      />,
    );

    const container = screen.getByTestId('express-login-setting');
    expect(screen.getByRole('switch')).toBeChecked();
    expect(container).toHaveAttribute('aria-busy', 'false');

    // Before the deletion of target A (did:plc:one) is reflected in props, the
    // user switches the target to B (still present) and the save starts.
    const trigger = screen.getByLabelText('Target handle');
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('option', { name: '@two.bsky.social' }));

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:two',
        delay: 'normal',
      });
    });
    expect(container).toHaveAttribute('aria-busy', 'true');

    // Server-confirmed props after A's deletion turn Express off while the
    // save referencing B (which still exists) is in flight.
    rerender(
      <ExpressLoginSetting
        initialEnabled={false}
        initialTargetDid={null}
        initialDelay="normal"
        handles={[twoHandles[1], threeHandles[2]]}
      />,
    );
    expect(container).toHaveAttribute('aria-busy', 'true');

    // The save for B fails: state must stay at the server-confirmed OFF
    // instead of rolling back to the pre-deletion ON.
    await act(async () => {
      resolveSave(false);
    });

    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
      expect(toast.error).toHaveBeenCalledWith('Could not save your changes.');
    });
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('keeps the latest confirmed ON when a stale OFF prop arrives during a failing delay save', async () => {
    let resolveOff!: (val: boolean) => void;
    let resolveOn!: (val: boolean) => void;
    let resolveDelay!: (val: boolean) => void;
    vi.mocked(actions.updateExpressLoginAction)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOff = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOn = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveDelay = resolve; }));

    const { rerender } = render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );

    const container = screen.getByTestId('express-login-setting');
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeChecked();

    // ① Save OFF successfully
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenNthCalledWith(1, {
        enabled: false,
        targetDid: 'did:plc:one',
        delay: 'normal',
      });
    });
    await act(async () => {
      resolveOff(true);
    });
    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
    expect(screen.getByRole('switch')).not.toBeChecked();

    // ② Save ON successfully
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenNthCalledWith(2, {
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'normal',
      });
    });
    await act(async () => {
      resolveOn(true);
    });
    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
    expect(screen.getByRole('switch')).toBeChecked();

    // ③ Start saving the delay change (in flight)
    fireEvent.click(screen.getByRole('radio', { name: 'Long (4s)' }));
    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenNthCalledWith(3, {
        enabled: true,
        targetDid: 'did:plc:one',
        delay: 'long',
      });
    });
    expect(container).toHaveAttribute('aria-busy', 'true');

    // ①'s stale OFF props arrive late while ③ is in flight; the target handle
    // still exists, so this must be treated as stale and not as an external
    // server-confirmed update.
    rerender(
      <ExpressLoginSetting
        initialEnabled={false}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={twoHandles}
      />,
    );
    expect(container).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('switch')).toBeChecked();

    // ③ fails: roll back to the latest confirmed ON, not the stale OFF
    await act(async () => {
      resolveDelay(false);
    });

    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
      expect(toast.error).toHaveBeenCalledWith('Could not save your changes.');
    });
    expect(screen.getByRole('switch')).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Normal (2s)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('lists multiple candidates and handles long handles without breaking selection', async () => {
    vi.mocked(actions.updateExpressLoginAction).mockResolvedValue(true);
    const longHandle = 'a-very-long-handle-name-that-needs-to-wrap.example.com';
    const handlesWithLong = [
      ...twoHandles,
      { did: 'did:plc:long', handle: longHandle },
    ];

    render(
      <ExpressLoginSetting
        initialEnabled={true}
        initialTargetDid="did:plc:one"
        initialDelay="normal"
        handles={handlesWithLong}
      />,
    );

    const trigger = screen.getByLabelText('Target handle');
    fireEvent.click(trigger);

    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent('@one.bsky.social');
    expect(options[1]).toHaveTextContent('@two.bsky.social');
    const longOption = screen.getByRole('option', {
      name: `@${longHandle}`,
    });
    expect(longOption).toHaveClass('whitespace-normal');
    expect(longOption).toHaveClass('[overflow-wrap:anywhere]');

    fireEvent.click(longOption);

    await waitFor(() => {
      expect(actions.updateExpressLoginAction).toHaveBeenCalledWith({
        enabled: true,
        targetDid: 'did:plc:long',
        delay: 'normal',
      });
    });
    expect(trigger).toHaveTextContent(`@${longHandle}`);
  });
});
