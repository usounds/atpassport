// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/utils';
import { render as rawRender } from '@testing-library/react';
import { getLocale } from 'next-intl/server';
import ErrorPage from '../[locale]/error';
import NotFound from '../[locale]/not-found';
import GlobalError from '../global-error';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getLocale: vi.fn(async () => 'en'),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

describe('Error and NotFound pages', () => {
  it('renders ErrorPage with digest and triggers retry', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('boom'), { digest: 'err-123' });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { container } = render(<ErrorPage error={error} retry={retry} />);

    expect(screen.getByRole('heading', { name: 'error_title', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('error_message')).toBeInTheDocument();
    expect(screen.getByText('ID: err-123')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'back_home' })).toHaveAttribute('href', '/');
    // Refreshed shell (Tailwind-based PassportPage/PassportBook) is used
    expect(container.querySelector('.bg-brand-paper')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
    errSpy.mockRestore();
  });

  it('renders ErrorPage without digest', () => {
    const retry = vi.fn();
    const error = new Error('boom');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<ErrorPage error={error} retry={retry} />);

    expect(screen.queryByText(/^ID:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument();
    errSpy.mockRestore();
  });

  it('renders NotFound page with 404 stamp and locale home link', async () => {
    const ui = await NotFound();
    const { container } = render(ui);

    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'not_found_title', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('not_found_message')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'back_home' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/en');
    // Refreshed shell (Tailwind-based PassportPage/PassportBook) is used
    expect(container.querySelector('.bg-brand-paper')).not.toBeNull();
  });

  it('renders NotFound page with the current locale in the home link', async () => {
    vi.mocked(getLocale).mockResolvedValueOnce('ja');

    const ui = await NotFound();
    render(ui);

    expect(screen.getByRole('link', { name: 'back_home' })).toHaveAttribute('href', '/ja');
  });

  it('renders GlobalError with digest and triggers retry', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('fatal'), { digest: 'global-1' });

    render(<GlobalError error={error} retry={retry} />);

    expect(screen.getByRole('heading', { name: 'Something went wrong', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('ID: global-1')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /Try again/i });
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    expect(retry).toHaveBeenCalledTimes(1);
    const homeLink = screen.getByRole('link', { name: /Home/ });
    expect(homeLink).toHaveAttribute('href', '/');
  });

  it('renders GlobalError without digest', () => {
    const retry = vi.fn();
    const error = new Error('fatal');

    render(<GlobalError error={error} retry={retry} />);

    expect(screen.queryByText(/^ID:/)).not.toBeInTheDocument();
  });

  it('renders GlobalError without <style> elements, outline:none, or #fffdf7 background', () => {
    const retry = vi.fn();
    const error = new Error('fatal');

    // GlobalError is rendered outside the app providers (Mantine/Emotion inject styles).
    const { container } = rawRender(<GlobalError error={error} retry={retry} />);

    expect(container.querySelectorAll('style')).toHaveLength(0);
    const styled = Array.from(container.querySelectorAll<HTMLElement>('[style]'));
    expect(styled.length).toBeGreaterThan(0);
    for (const el of styled) {
      const style = el.getAttribute('style') ?? '';
      expect(style).not.toMatch(/outline\s*:\s*none/i);
    }
    const main = container.querySelector('main');
    expect(main).not.toBeNull();
    const mainStyle = main?.getAttribute('style') ?? '';
    expect(mainStyle).not.toContain('#fffdf7');
    expect(mainStyle.toLowerCase()).not.toContain('rgb(255, 253, 247)');
  });
});
