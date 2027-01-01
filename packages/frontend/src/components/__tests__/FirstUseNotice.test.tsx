// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/utils';
import { FirstUseNotice } from '../FirstUseNotice';

describe('FirstUseNotice', () => {
  it('renders a labelled section with the origin in a bdi element', () => {
    render(
      <FirstUseNotice
        title="First time using this app"
        notice="Domain ownership does not guarantee app safety"
        origin="https://app.example"
      />,
    );

    const notice = screen.getByTestId('first-use-notice');
    expect(notice.tagName).toBe('SECTION');
    expect(notice).toHaveAttribute('aria-labelledby', 'first-use-title');
    expect(notice).toHaveClass('mx-4', 'mt-4', 'sm:mx-5');

    const heading = screen.getByRole('heading', { level: 2, name: 'First time using this app' });
    expect(heading).toHaveAttribute('id', 'first-use-title');

    expect(screen.getByText('Domain ownership does not guarantee app safety')).toBeInTheDocument();

    const origin = screen.getByText('https://app.example');
    expect(origin.tagName).toBe('BDI');
    expect(origin).toHaveAttribute('dir', 'ltr');
  });

  it('removes outer margin when embedded', () => {
    render(
      <FirstUseNotice
        title="First time"
        notice="Notice"
        origin="https://app.example"
        embedded
      />,
    );

    const notice = screen.getByTestId('first-use-notice');
    expect(notice).toHaveClass('m-0');
    expect(notice).not.toHaveClass('mx-4');
  });

  it('renders the optional footer slot only when provided', () => {
    const { unmount } = render(
      <FirstUseNotice
        title="First time"
        notice="Notice"
        origin="https://app.example"
        footer={
          <a href="https://app.example/terms">Terms of Service</a>
        }
      />,
    );

    const footerLink = screen.getByRole('link', { name: 'Terms of Service' });
    expect(footerLink).toHaveAttribute('href', 'https://app.example/terms');
    expect(footerLink.closest('div')).toHaveClass('mt-3', 'border-t', 'border-border', 'pt-2');
    unmount();

    render(
      <FirstUseNotice title="First time" notice="Notice" origin="https://app.example" />,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
