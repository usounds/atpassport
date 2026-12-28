// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { AddHandleClient } from '../AddHandleClient';
import { initializeSession, registerHandle } from '@/lib/actions';
import { notifications } from '@mantine/notifications';

const replaceMock = vi.fn();

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => {
      const fn = (key: string) => key;
      fn.rich = (key: string) => key;
      return fn;
    },
    useLocale: () => 'en',
  };
});

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('@/lib/actions', () => ({
  initializeSession: vi.fn(),
  registerHandle: vi.fn(),
}));

vi.mock('@mantine/notifications', () => ({
  notifications: { show: vi.fn() },
}));

describe('AddHandleClient', () => {
  const locationReplace = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: { replace: locationReplace },
      configurable: true,
    });
  });

  it('shows link to handles when already registered without callback', () => {
    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        isAlreadyRegistered={true}
        needsConsent={false}
      />,
    );

    expect(screen.getByText('already_registered')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'open_handles' })).toHaveAttribute('href', '/handles');
  });

  it('requires consent when needsConsent=true, registers, and redirects to callback', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(undefined);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://app.example/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={true}
        cancelUrl="https://app.example/cancel"
      />,
    );

    const submit = screen.getByRole('button', { name: 'register_and_continue' });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(locationReplace).toHaveBeenCalledWith(expect.stringContaining('https://app.example/cb'));
    });
  });

  it('shows error notification when registration fails', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(undefined);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: false, error: 'rate_limit' });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        isAlreadyRegistered={false}
        needsConsent={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'register_only' }));

    await waitFor(() => {
      expect(notifications.show).toHaveBeenCalledWith({ message: 'rate_limit', color: 'red' });
    });
    errSpy.mockRestore();
  });
});
