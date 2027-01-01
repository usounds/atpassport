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
    expect(props.position).toBe('top-right');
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
