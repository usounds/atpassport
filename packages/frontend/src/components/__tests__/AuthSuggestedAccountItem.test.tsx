// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { AuthSuggestedAccountItem } from '../AuthSuggestedAccountItem';
import { initializeSession, registerHandle } from '@/lib/actions';
import { notifications } from '@mantine/notifications';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useLocale: () => 'en',
    useTranslations: () => {
      const fn = (key: string) => key;
      fn.rich = (key: string) => key;
      return fn;
    },
  };
});

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/lib/actions', () => ({
  initializeSession: vi.fn(),
  registerHandle: vi.fn(),
}));

vi.mock('@mantine/notifications', () => ({
  notifications: { show: vi.fn(), update: vi.fn() },
}));

const item = {
  uuid: 'u1',
  did: 'did:plc:alice',
  handle: 'alice.bsky.social' as any,
  pdsUrl: 'https://bsky.social',
  createdAt: '2026-01-01',
  profile: { did: 'did:plc:alice' as `did:${string}:${string}`, handle: 'alice.bsky.social' as any, displayName: 'Alice' },
};

describe('AuthSuggestedAccountItem', () => {
  const replaceMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: { replace: replaceMock },
      configurable: true,
    });
  });

  it('requires consent when needsConsent=true, registers, and redirects on click', async () => {
    const onSelect = vi.fn();
    vi.mocked(initializeSession).mockResolvedValueOnce(undefined);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });

    render(
      <AuthSuggestedAccountItem
        item={item}
        callback="https://app.example/cb"
        atpstate="st-1"
        domain="app.example"
        onSelect={onSelect}
        needsConsent
      />,
    );

    const submit = screen.getByRole('button', { name: 'register_and_auth' });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(initializeSession).toHaveBeenCalled();
      expect(registerHandle).toHaveBeenCalledWith('alice.bsky.social');
      expect(replaceMock).toHaveBeenCalledWith(expect.stringContaining('https://app.example/cb'));
    });
  });

  it('shows error notification when registerHandle fails', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(undefined);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: false, error: 'rate_limited' });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <AuthSuggestedAccountItem
        item={item}
        callback="https://app.example/cb"
        domain="app.example"
        onSelect={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'register_and_auth' }));

    await waitFor(() => {
      expect(notifications.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'auth-loading', message: 'rate_limited', color: 'red' }),
      );
    });
    errSpy.mockRestore();
  });
});
