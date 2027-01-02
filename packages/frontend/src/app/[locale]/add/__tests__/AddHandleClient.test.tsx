// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@/test/utils';
import { AddHandleClient } from '../AddHandleClient';
import { initializeSession, registerHandle } from '@/lib/actions';
import { toast } from 'sonner';

const replaceMock = vi.fn();
const testState = vi.hoisted(() => ({ locale: 'en' }));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: (namespace?: string) => {
      const fn = ((key: string) => key) as ((key: string) => string) & {
        rich: (
          key: string,
          tags?: Record<string, (chunks: React.ReactNode) => React.ReactNode>,
        ) => React.ReactNode;
      };
      fn.rich = (key, tags) => {
        if (namespace === 'Home' && key === 'agree_to_terms' && tags) {
          return (
            <>
              I agree to the {tags.terms('Terms')} and {tags.privacy('Privacy Policy')}
            </>
          );
        }
        return key;
      };
      return fn;
    },
    useLocale: () => testState.locale,
  };
});

vi.mock('@/i18n/routing', () => ({
  Link: ({
    children,
    href,
    target,
    rel,
    locale,
    ...rest
  }: React.ComponentProps<'a'> & { href: string; locale?: string }) => (
    <a href={href} target={target} rel={rel} data-locale={locale} {...rest}>
      {children}
    </a>
  ),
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
    testState.locale = 'en';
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

    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    const submit = screen.getByRole('button', { name: 'register_and_continue' });
    expect(submit).toBeDisabled();
    expect(checkbox).toBeRequired();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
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
    expect(screen.getByRole('group', { name: 'first_use_title' })).not.toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    }));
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
    const warning = await screen.findByRole('group', { name: 'unverified_domain_title' });
    expect(warning).toHaveAttribute('data-testid', 'unverified-warning');
    expect(warning).toHaveAccessibleDescription('unverified_domain_message');
    expect(warning).toHaveFocus();
    expect(locationReplace).not.toHaveBeenCalled();
    expect(registerHandle).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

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
    expect(initializeSession).toHaveBeenCalledTimes(1);
    expect(registerHandle).toHaveBeenCalledTimes(1);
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

    const warning = await screen.findByRole('group', { name: 'unverified_domain_title' });
    expect(warning).toHaveFocus();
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

  it('shows error notification when registration fails and restores focus to the register button', async () => {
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
    const submit = screen.getByRole('button', { name: 'register_only' });
    expect(submit).toBeEnabled();
    expect(submit).not.toHaveAttribute('aria-busy');
    await waitFor(() => expect(submit).toHaveFocus());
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

  it('toggles consent from the label text but not from legal link clicks and localizes legal links', () => {
    const { unmount } = render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        isAlreadyRegistered={false}
        needsConsent={true}
      />,
    );

    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    expect(checkbox).toBeRequired();
    const submit = screen.getByRole('button', { name: 'register_only' });
    expect(submit).toBeDisabled();
    const label = document.querySelector(`label[for="${checkbox.id}"]`) as HTMLLabelElement;
    expect(label).not.toBeNull();
    const terms = within(label).getByRole('link', { name: 'Terms' });
    const privacy = within(label).getByRole('link', { name: 'Privacy Policy' });

    expect(terms).toHaveAttribute('href', '/terms');
    expect(terms).toHaveAttribute('target', '_blank');
    expect(terms).toHaveAttribute('rel', 'noopener noreferrer');
    expect(terms).toHaveAttribute('data-locale', 'en');
    expect(privacy).toHaveAttribute('href', '/privacy');
    expect(privacy).toHaveAttribute('target', '_blank');
    expect(privacy).toHaveAttribute('rel', 'noopener noreferrer');
    expect(privacy).toHaveAttribute('data-locale', 'en');

    const preventNavigation = (event: Event) => event.preventDefault();
    terms.addEventListener('click', preventNavigation);
    privacy.addEventListener('click', preventNavigation);

    fireEvent.click(terms);
    expect(checkbox).not.toBeChecked();
    expect(submit).toBeDisabled();
    fireEvent.click(privacy);
    expect(checkbox).not.toBeChecked();
    expect(submit).toBeDisabled();

    fireEvent.click(label);
    expect(checkbox).toBeChecked();
    expect(submit).toBeEnabled();
    fireEvent.click(terms);
    expect(checkbox).toBeChecked();
    expect(submit).toBeEnabled();
    fireEvent.click(privacy);
    expect(checkbox).toBeChecked();
    expect(submit).toBeEnabled();

    unmount();
    testState.locale = 'ja';
    const jaRender = render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        isAlreadyRegistered={false}
        needsConsent={true}
      />,
    );
    const jaCheckbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    const jaLabel = document.querySelector(`label[for="${jaCheckbox.id}"]`) as HTMLLabelElement;
    expect(within(jaLabel).getByRole('link', { name: 'Terms' })).toHaveAttribute('data-locale', 'ja');
    expect(within(jaLabel).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('data-locale', 'ja');
    jaRender.unmount();

    testState.locale = 'de';
    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        isAlreadyRegistered={false}
        needsConsent={true}
      />,
    );
    const deCheckbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    const deLabel = document.querySelector(`label[for="${deCheckbox.id}"]`) as HTMLLabelElement;
    expect(within(deLabel).getByRole('link', { name: 'Terms' })).toHaveAttribute('data-locale', 'en');
    expect(within(deLabel).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('data-locale', 'en');
  });

  it('shows confirmation_required origin, focuses the first-use group, and resends with confirm=true on the next click', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          { error: 'confirmation_required', appOrigin: 'https://approve.example.test:8443' },
          { status: 403 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({ redirectUrl: 'https://approve.example.test:8443/cb?username=alice.bsky.social' }),
      );

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://approve.example.test:8443/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={false}
        appOrigin="https://app.example"
        isVerified={true}
      />,
    );

    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));

    const group = await screen.findByRole('group', { name: 'first_use_title' });
    expect(group).toHaveFocus();
    expect(group).toHaveAccessibleDescription(
      /first_use_notice.*https:\/\/approve\.example\.test:8443/,
    );
    expect(screen.getByTestId('first-use-notice')).toHaveTextContent(
      'https://approve.example.test:8443',
    );
    expect(status).toBeEmptyDOMElement();
    expect(screen.getByRole('button', { name: 'register_and_continue' })).toBeEnabled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      '/api/authentication/complete',
      expect.objectContaining({
        body: JSON.stringify({
          callback: 'https://approve.example.test:8443/cb',
          atpstate: 'st',
          did: 'did:plc:1',
          verified: true,
          refreshIdentity: true,
        }),
      }),
    );
    expect(initializeSession).toHaveBeenCalledTimes(1);
    expect(registerHandle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      '/api/authentication/complete',
      expect.objectContaining({
        body: JSON.stringify({
          callback: 'https://approve.example.test:8443/cb',
          atpstate: 'st',
          did: 'did:plc:1',
          confirm: true,
          verified: true,
          refreshIdentity: true,
        }),
      }),
    );
    expect(initializeSession).toHaveBeenCalledTimes(1);
    expect(registerHandle).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(locationReplace).toHaveBeenCalledWith(
        'https://approve.example.test:8443/cb?username=alice.bsky.social',
      );
    });
  });

  it('keeps focus elsewhere and announces the first-use notice with the API origin while waiting', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    let resolveFetch!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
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
      />,
    );

    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    checkbox.focus();
    expect(checkbox).toHaveFocus();

    await act(async () => {
      resolveFetch(
        Response.json(
          { error: 'confirmation_required', appOrigin: 'https://approve.example.test:8443' },
          { status: 403 },
        ),
      );
    });

    const group = screen.getByRole('group', { name: 'first_use_title' });
    expect(group).not.toHaveFocus();
    expect(checkbox).toHaveFocus();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('first_use_title');
    expect(status).toHaveTextContent('https://approve.example.test:8443');
  });

  it('keeps focus elsewhere and announces the warning title and description while waiting', async () => {
    vi.mocked(initializeSession).mockResolvedValueOnce(true);
    vi.mocked(registerHandle).mockResolvedValueOnce({ success: true });
    let resolveFetch!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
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
      />,
    );

    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms and Privacy Policy',
    });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'register_and_continue' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    checkbox.focus();

    await act(async () => {
      resolveFetch(Response.json({ error: 'verification_required' }, { status: 403 }));
    });

    const warning = screen.getByRole('group', { name: 'unverified_domain_title' });
    expect(warning).not.toHaveFocus();
    expect(checkbox).toHaveFocus();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('unverified_domain_title');
    expect(status).toHaveTextContent('unverified_domain_message');
  });

  it('keeps the label, disables the button and cancel link with aria-busy while loading', async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="https://app.example/cb"
        atpstate="st"
        isAlreadyRegistered={true}
        needsConsent={false}
        cancelUrl="https://app.example/cb?error=access_denied&atpstate=st"
        appOrigin="https://app.example"
        isVerified={true}
      />,
    );

    const submit = screen.getByRole('button', { name: 'register_and_continue' });
    fireEvent.click(submit);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');
    expect(submit).toHaveTextContent('register_and_continue');
    expect(screen.getByRole('button', { name: 'register_and_continue' })).toBe(submit);
    expect(submit).toHaveClass('relative');
    const spinner = submit.querySelector('svg[aria-hidden="true"]');
    expect(spinner).not.toBeNull();
    expect(spinner).toHaveClass('absolute', 'top-1/2', 'left-4', '-translate-y-1/2', 'animate-spin');

    const cancel = screen.getByRole('link', { name: 'cancel_and_return' });
    expect(cancel).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(cancel);
    expect(locationReplace).not.toHaveBeenCalled();

    fireEvent.click(submit);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(initializeSession).not.toHaveBeenCalled();
    expect(registerHandle).not.toHaveBeenCalled();

    await act(async () => {
      resolveFetch(
        Response.json({ redirectUrl: 'https://app.example/cb?username=alice.bsky.social' }),
      );
    });
    expect(locationReplace).toHaveBeenCalledWith(
      'https://app.example/cb?username=alice.bsky.social',
    );
  });

  it('uses the same warning area for loopback and unverified domains with distinct titles', () => {
    const { unmount } = render(
      <AddHandleClient
        handle="alice.bsky.social"
        did="did:plc:1"
        pdsUrl="https://bsky.social"
        callback="http://localhost:3000/cb"
        atpstate="st"
        isAlreadyRegistered={false}
        needsConsent={false}
        appOrigin="http://localhost:3000"
        isLoopback={true}
        isVerified={false}
      />,
    );

    const loopbackWarning = screen.getByRole('group', { name: 'loopback_warning_title' });
    expect(loopbackWarning).toHaveAttribute('data-testid', 'unverified-warning');
    expect(loopbackWarning).toHaveAccessibleDescription('loopback_warning_message');
    expect(loopbackWarning).not.toHaveFocus();
    unmount();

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
        isLoopback={false}
        isVerified={false}
      />,
    );

    const unverifiedWarning = screen.getByRole('group', { name: 'unverified_domain_title' });
    expect(unverifiedWarning).toHaveAttribute('data-testid', 'unverified-warning');
    expect(unverifiedWarning).toHaveAccessibleDescription('unverified_domain_message');
    expect(unverifiedWarning).not.toHaveFocus();
  });
});
