// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { AddHandleClient } from '../AddHandleClient';
import { initializeSession, registerHandle } from '@/lib/actions';
import { toast } from 'sonner';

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

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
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

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('requires consent when needsConsent=true, registers, and completes through the server check', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ redirectUrl: 'https://app.example/cb?username=alice.bsky.social' }),
    );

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
        appOrigin="https://app.example"
        isVerified={true}
      />,
    );

    const submit = screen.getByRole('button', { name: 'register_and_continue' });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/authentication/complete',
        expect.objectContaining({
          method: 'POST',
          credentials: 'same-origin',
          body: JSON.stringify({
            callback: 'https://app.example/cb',
            atpstate: 'st',
            did: 'did:plc:1',
            verified: true,
            refreshIdentity: true,
          }),
        }),
      );
      expect(locationReplace).toHaveBeenCalledWith('https://app.example/cb?username=alice.bsky.social');
      expect(toast.loading).toHaveBeenCalledWith('departure', {
        duration: Infinity,
        dismissible: false,
        closeButton: false,
      });
    });
  });

  it('registers and completes directly with confirm=true for a first-use app without a modal', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ redirectUrl: 'https://app.example/cb?username=alice.bsky.social' }),
    );

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://app.example/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={true}
        appOrigin="https://app.example"
        isVerified={true}
        requiresConfirmation={true}
      />,
    );

    expect(screen.getByTestId('first-use-notice')).toHaveTextContent('https://app.example');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/authentication/complete',
        expect.objectContaining({
          body: JSON.stringify({
            callback: 'https://app.example/cb',
            atpstate: 'st',
            did: 'did:plc:1',
            confirm: true,
            verified: true,
            refreshIdentity: true,
          }),
        }),
      );
      expect(locationReplace).toHaveBeenCalledWith('https://app.example/cb?username=alice.bsky.social');
      expect(initializeSession).toHaveBeenCalledTimes(1);
      expect(registerHandle).toHaveBeenCalledTimes(1);
    });
  });

  it('shows the verification warning and retries manually after verification is lost', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ error: 'verification_required' }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ redirectUrl: 'https://app.example/cb?username=alice.bsky.social' }));

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://app.example/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={false}
        appOrigin="https://app.example"
        isVerified={true}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    await waitFor(() => expect(screen.getByTestId('unverified-warning')).toBeInTheDocument());
    expect(locationReplace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      '/api/authentication/complete',
      expect.objectContaining({
        body: JSON.stringify({
          callback: 'https://app.example/cb',
          atpstate: 'st',
          did: 'did:plc:1',
          refreshIdentity: true,
        }),
      }),
    );
    await waitFor(() => {
      expect(locationReplace).toHaveBeenCalledWith('https://app.example/cb?username=alice.bsky.social');
    });
  });

  it('clears the first-use notice when verification is lost after selecting register', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ error: 'verification_required' }, { status: 403 }),
    );

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://app.example/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={false}
        appOrigin="https://app.example"
        isVerified={true}
        requiresConfirmation={true}
      />,
    );

    expect(screen.getByTestId('first-use-notice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await waitFor(() => expect(screen.getByTestId('unverified-warning')).toBeInTheDocument());
    expect(screen.queryByTestId('first-use-notice')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/authentication/complete',
      expect.objectContaining({
        body: JSON.stringify({
          callback: 'https://app.example/cb',
          atpstate: 'st',
          did: 'did:plc:1',
          confirm: true,
          verified: true,
          refreshIdentity: true,
        }),
      }),
    );
    expect(locationReplace).not.toHaveBeenCalled();
  });

  it('shows error notification when registration fails', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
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
      expect(toast.error).toHaveBeenCalledWith('rate_limit');
    });
    errSpy.mockRestore();
  });

  it('shows a success toast when registering without a callback', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });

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
      expect(toast.success).toHaveBeenCalledWith('success');
      expect(replaceMock).toHaveBeenCalledWith('/handles');
    });
  });
});
