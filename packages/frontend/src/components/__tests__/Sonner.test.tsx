// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { Toaster } from '@/components/ui/sonner';

const captured = vi.hoisted(() => ({
  props: null as Record<string, any> | null,
  children: null as React.ReactNode,
}));

vi.mock('sonner', async () => {
  const React = await import('react');
  return {
    Toaster: React.forwardRef(function MockSonner(
      props: Record<string, any>,
      ref: React.ForwardedRef<HTMLElement>,
    ) {
      captured.props = props;
      return React.createElement(
        'section',
        { ref, 'data-testid': 'sonner-section' },
        captured.children,
      );
    }),
  };
});

describe('Toaster', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured.props = null;
    captured.children = null;
    window.localStorage.clear();
  });

  it('configures Sonner with the design-system defaults', async () => {
    render(<Toaster />);

    await waitFor(() => {
      expect(captured.props?.theme).toBe('light');
    });

    const props = captured.props!;
    expect(props.position).toBe('bottom-left');
    expect(props.offset).toEqual({
      bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
      left: 'calc(24px + env(safe-area-inset-left, 0px))',
      right: 'calc(24px + env(safe-area-inset-right, 0px))',
    });
    expect(props.mobileOffset).toEqual({
      bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
      left: 'calc(16px + max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)))',
      right:
        'calc(16px + max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)))',
    });
    expect(props.closeButton).toBe(true);
    expect(props.richColors).toBe(false);
    expect(props.className).toContain('toaster');
    expect(props.className).toContain('group');
    expect(props.style['--normal-bg']).toBe('var(--popover)');
    expect(props.style['--normal-text']).toBe('var(--popover-foreground)');
    expect(props.style['--normal-border']).toBe('var(--border)');
    expect(props.style['--border-radius']).toBe('var(--radius)');
    expect(props.toastOptions.closeButtonAriaLabel).toBe('Close');
    expect(props).not.toHaveProperty('closeButtonAriaLabel');
    expect(Object.keys(props.icons)).toEqual(
      expect.arrayContaining(['success', 'info', 'warning', 'error', 'loading']),
    );
    expect(props.icons.loading.props.className).toContain('animate-spin');
    expect(props.icons.loading.props.className).toContain('motion-reduce:animate-none');
  });

  it('uses the resolved dark theme from ThemeProvider', async () => {
    window.localStorage.setItem('theme', 'dark');
    render(<Toaster />);

    await waitFor(() => {
      expect(captured.props?.theme).toBe('dark');
    });
  });

  it('bridges closeButtonAriaLabel into toastOptions without leaking it to Sonner', async () => {
    render(<Toaster closeButtonAriaLabel="閉じる" />);

    await waitFor(() => expect(captured.props).not.toBeNull());
    const props = captured.props!;
    expect(props.toastOptions.closeButtonAriaLabel).toBe('閉じる');
    expect(props).not.toHaveProperty('closeButtonAriaLabel');
  });

  it('prefers the wrapper closeButtonAriaLabel prop and falls back to toastOptions', async () => {
    const { unmount } = render(
      <Toaster
        closeButtonAriaLabel="Prop label"
        toastOptions={{ closeButtonAriaLabel: 'Options label', duration: 1234 }}
      />,
    );
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.toastOptions.closeButtonAriaLabel).toBe('Prop label');
    expect(captured.props!.toastOptions.duration).toBe(1234);
    unmount();

    captured.props = null;
    render(<Toaster toastOptions={{ closeButtonAriaLabel: 'Options label' }} />);
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.toastOptions.closeButtonAriaLabel).toBe('Options label');
  });

  it('resolves asymmetric mobileOffset partial overrides to the same horizontal insets with env floors', async () => {
    const leftCandidate = 'calc(16px + env(safe-area-inset-left, 0px))';
    const rightCandidate = 'calc(16px + env(safe-area-inset-right, 0px))';
    const safeLeft = 'env(safe-area-inset-left, 0px)';
    const safeRight = 'env(safe-area-inset-right, 0px)';
    const defaultBottom = 'calc(16px + env(safe-area-inset-bottom, 0px))';

    const cases: Array<{
      input: Record<string, string | number>;
      horizontal: string;
    }> = [
      {
        input: { left: 16 },
        horizontal: `max(16px, ${rightCandidate}, ${safeLeft}, ${safeRight})`,
      },
      {
        input: { right: 32 },
        horizontal: `max(${leftCandidate}, 32px, ${safeLeft}, ${safeRight})`,
      },
      {
        input: { left: 16, right: 20 },
        horizontal: `max(16px, 20px, ${safeLeft}, ${safeRight})`,
      },
    ];

    for (const { input, horizontal } of cases) {
      captured.props = null;
      const { unmount } = render(<Toaster mobileOffset={input} />);
      await waitFor(() => expect(captured.props).not.toBeNull());
      const mobileOffset = captured.props!.mobileOffset;
      expect(mobileOffset.left).toBe(horizontal);
      expect(mobileOffset.right).toBe(horizontal);
      expect(mobileOffset.bottom).toBe(defaultBottom);
      expect(mobileOffset).not.toHaveProperty('top');
      unmount();
    }
  });

  it('resolves scalar mobileOffset to identical horizontal insets and env floors on every side', async () => {
    render(<Toaster mobileOffset={16} />);
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.mobileOffset).toEqual({
      top: 'max(16px, env(safe-area-inset-top, 0px))',
      bottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
      left: 'max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))',
      right: 'max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))',
    });
  });

  it('keeps safe-area env floors for desktop offset partial and scalar overrides', async () => {
    const defaultOffset = {
      bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
      left: 'calc(24px + env(safe-area-inset-left, 0px))',
      right: 'calc(24px + env(safe-area-inset-right, 0px))',
    };

    const partial = render(<Toaster offset={{ left: 10 }} />);
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.offset).toEqual({
      left: 'max(10px, env(safe-area-inset-left, 0px))',
      right: defaultOffset.right,
      bottom: defaultOffset.bottom,
    });
    partial.unmount();

    captured.props = null;
    const partialTop = render(<Toaster offset={{ top: 8, bottom: 12 }} />);
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.offset).toEqual({
      top: 'max(8px, env(safe-area-inset-top, 0px))',
      bottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
      left: defaultOffset.left,
      right: defaultOffset.right,
    });
    partialTop.unmount();

    captured.props = null;
    render(<Toaster offset={10} />);
    await waitFor(() => expect(captured.props).not.toBeNull());
    expect(captured.props!.offset).toEqual({
      top: 'max(10px, env(safe-area-inset-top, 0px))',
      right: 'max(10px, env(safe-area-inset-right, 0px))',
      bottom: 'max(10px, env(safe-area-inset-bottom, 0px))',
      left: 'max(10px, env(safe-area-inset-left, 0px))',
    });
  });

  it('moves focus from a non-front toast to the front toast on Escape and lets the event bubble', async () => {
    captured.children = (
      <>
        <div data-sonner-toast data-front="true" data-testid="front-toast" tabIndex={0} />
        <div data-sonner-toast data-front="false">
          <button type="button" data-close-button data-testid="back-close">
            close
          </button>
        </div>
      </>
    );

    render(<Toaster />);

    const frontToast = screen.getByTestId('front-toast');
    const backClose = screen.getByTestId('back-close');
    backClose.focus();
    expect(backClose).toHaveFocus();

    const documentKeyDown = vi.fn();
    document.addEventListener('keydown', documentKeyDown);
    try {
      fireEvent.keyDown(backClose, { key: 'Escape' });
      expect(frontToast).toHaveFocus();
      expect(documentKeyDown).toHaveBeenCalledTimes(1);

      frontToast.focus();
      fireEvent.keyDown(frontToast, { key: 'Escape' });
      expect(frontToast).toHaveFocus();
    } finally {
      document.removeEventListener('keydown', documentKeyDown);
    }
  });
});
