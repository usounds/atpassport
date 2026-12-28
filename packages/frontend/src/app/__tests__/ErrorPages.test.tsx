// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/utils';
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

    render(<ErrorPage error={error} retry={retry} />);

    expect(screen.getByText('error_title')).toBeInTheDocument();
    expect(screen.getByText('ID: err-123')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
    errSpy.mockRestore();
  });

  it('renders NotFound page with 404 stamp and locale home link', async () => {
    const ui = await NotFound();
    render(ui);

    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('not_found_title')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'back_home' })).toHaveAttribute('href', '/en');
  });

  it('renders GlobalError with digest and triggers retry', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('fatal'), { digest: 'global-1' });

    render(<GlobalError error={error} retry={retry} />);

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('ID: global-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
