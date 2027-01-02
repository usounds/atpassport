// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@/test/utils';
import { CancelReturnLink } from '../CancelReturnLink';

describe('CancelReturnLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('location', { replace: vi.fn() });
  });

  it('renders a real link with the given href and label', () => {
    render(<CancelReturnLink href="https://app.example/cancel" label="Cancel and go back" />);

    const link = screen.getByRole('link', { name: 'Cancel and go back' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', 'https://app.example/cancel');
    expect(link).not.toHaveAttribute('aria-disabled');
  });

  it('replaces the location when clicked', () => {
    render(<CancelReturnLink href="https://app.example/cancel" label="Cancel and go back" />);

    fireEvent.click(screen.getByRole('link', { name: 'Cancel and go back' }));
    expect(window.location.replace).toHaveBeenCalledWith('https://app.example/cancel');
  });

  it('exposes aria-disabled and suppresses navigation when disabled', () => {
    render(
      <CancelReturnLink
        href="https://app.example/cancel"
        label="Cancel and go back"
        disabled
      />,
    );

    const link = screen.getByRole('link', { name: 'Cancel and go back' });
    expect(link).toHaveAttribute('aria-disabled', 'true');
    expect(link).toHaveClass('pointer-events-none', 'opacity-50');
    expect(link).toHaveAttribute('href', 'https://app.example/cancel');

    fireEvent.click(link);
    expect(window.location.replace).not.toHaveBeenCalled();
  });
});
