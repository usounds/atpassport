// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@/test/utils';
import { DeveloperPortal } from '../DeveloperPortal';
import {
  resetDeveloperPortalStore,
  useDeveloperPortalStore,
} from '@/lib/developer-portal-store';
import { useProfileStore } from '@/lib/profile-store';
import { getStoredSession, listStoredSessions, deleteStoredSession, createAuthorizationUrl } from '@atcute/oauth-browser-client';
import { resolveHandle } from '@/lib/actions';
import { getProfile } from '@/lib/atproto';
import { toast } from 'sonner';

const requestHandleAssistMock = vi.fn();
const startIfRequestedMock = vi.fn(() => false);
const generateAuthUrlMock = vi.fn(() => ({ url: 'https://atpassport.net/en/authentication?cb=1', atpstate: 'st-1' }));
const clientGetMock = vi.fn();
const clientPostMock = vi.fn();

const stableT = Object.assign((key: string) => key, {
  rich: (key: string) => key,
});

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useLocale: () => 'en',
    useTranslations: () => stableT,
  };
});

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/lib/oauth', () => ({
  initOAuth: vi.fn(),
}));

vi.mock('@/lib/actions', () => ({
  resolveHandle: vi.fn(),
}));

vi.mock('@/lib/atproto', () => ({
  getProfile: vi.fn(),
}));

vi.mock('@atcute/client', () => ({
  Client: class {
    get = clientGetMock;
    post = clientPostMock;
  },
}));

vi.mock('@atcute/oauth-browser-client', () => ({
  createAuthorizationUrl: vi.fn(),
  getStoredSession: vi.fn(),
  listStoredSessions: vi.fn(() => []),
  deleteStoredSession: vi.fn(),
  OAuthUserAgent: class {},
}));

vi.mock('@atpassport/client/core', () => ({
  AtPassport: class {
    requestHandleAssist = requestHandleAssistMock;
    startIfRequested = startIfRequestedMock;
    generateAuthUrl = generateAuthUrlMock;
  },
  setAtpstateCookie: vi.fn(),
}));

vi.mock('@atpassport/client/ui', () => ({
  AtPassportIcon: () => <span>icon</span>,
}));

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(() => 'toast-1'),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('DeveloperPortal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(toast.loading).mockReturnValue('toast-1');
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetDeveloperPortalStore();
    useProfileStore.getState().clear();
    vi.mocked(createAuthorizationUrl).mockReset();
    requestHandleAssistMock.mockReset();
    startIfRequestedMock.mockReset();
    startIfRequestedMock.mockReturnValue(false);
    vi.mocked(listStoredSessions).mockReturnValue([]);
    vi.mocked(getStoredSession).mockReturnValue(null as any);
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:3001',
        host: 'localhost:3001',
        hostname: 'localhost',
        port: '3001',
        protocol: 'http:',
        href: 'http://localhost:3001/en/developers/verify',
        hash: '',
        pathname: '/en/developers/verify',
        search: '',
        assign: vi.fn(),
      },
      configurable: true,
    });
  });

  it('supports passport login fallback, manual login validation, and mock E2E verification/settings/withdraw/logout', async () => {
    requestHandleAssistMock.mockImplementationOnce(async ({ fallback }: { fallback: () => Promise<null> }) => fallback());
    vi.mocked(createAuthorizationUrl).mockResolvedValueOnce('https://pds.example/oauth' as any);

    render(<DeveloperPortal locale="en" />);
    expect(screen.queryByText('authenticating_title')).not.toBeInTheDocument();

    const passportBtn = await screen.findByRole('button', { name: /passport_login/i });
    fireEvent.click(passportBtn);
    await waitFor(() => expect(window.location.assign).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'manual_handle_input' }));
    const handleInput = screen.getByLabelText('login_handle');
    fireEvent.change(handleInput, { target: { value: 'invalid handle' } });
    fireEvent.click(screen.getByRole('button', { name: /login_button/i }));
    expect(toast.error).toHaveBeenCalledWith('error_title', {
      description: 'invalid_handle_format',
      duration: 5000,
    });

    fireEvent.click(screen.getByRole('button', { name: /Skip Login/i }));
    expect(await screen.findByRole('heading', { name: 'test.bsky.social' })).toBeInTheDocument();

    // Switch to New App Registration view and attempt file verify with invalid domain
    fireEvent.click(screen.getByRole('button', { name: 'new_app_registration' }));
    fireEvent.click(await screen.findByRole('button', { name: /method_file/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'bad domain!' } });
    expect(screen.getByRole('button', { name: 'next_step' })).toBeDisabled();
    expect(screen.getByText('invalid_domain_format')).toBeInTheDocument();

    // File verify fails with verification_mismatch
    clientPostMock.mockResolvedValueOnce({ data: { success: false, error: 'verification_mismatch' } });
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'fail.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'verification_mismatch',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // Valid file verify succeeds and refreshes list
    clientPostMock.mockResolvedValueOnce({ data: { success: true } });
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{ domain: 'valid.example', externalAppInfoStale: true, isPublic: true, method: 'file', status: 'approved', verifiedAt: '2026-12-01T00:00:00Z' }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /step_verify/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'valid.example' } });
    const refresh = Promise.withResolvers<unknown>();
    clientGetMock.mockReturnValueOnce(refresh.promise);
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(await screen.findByRole('heading', { name: 'valid.example' })).toBeInTheDocument();

    await waitFor(() => expect(clientGetMock).toHaveBeenCalledWith('net.atpassport.verify.list', { params: { refreshDomain: 'valid.example' } }));

    // Update settings (invalid_policy_url error, then success) directly in the right pane
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.update#invalid_policy_url' });
    fireEvent.click(await screen.findByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'invalid_policy_url',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    clientPostMock.mockResolvedValueOnce({ data: { success: true } });
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{ domain: 'valid.example', isPublic: false, method: 'file', status: 'approved', verifiedAt: '2026-12-01T00:00:00Z' }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'list_in_directory' })).not.toBeChecked());

    // Save boarding settings from the authoritative update response without reading the eventually consistent index.
    const listCalls = clientGetMock.mock.calls.length;
    clientPostMock.mockResolvedValueOnce({ data: { success: true, updatedDomain: {
      domain: 'valid.example', isPublic: false, method: 'file', status: 'approved',
      verifiedAt: '2026-12-29T00:00:00Z', boardingUrl: 'https://valid.example/auth/atpassport',
    } } });
    fireEvent.click(await screen.findByRole('switch', { name: 'boarding_enable_toggle' }));
    fireEvent.change(await screen.findByLabelText('boarding_url_label'), { target: { value: 'https://valid.example/auth/atpassport' } });
    fireEvent.change(screen.getByLabelText('privacy_policy_url'), { target: { value: 'https://valid.example/privacy' } });
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), { target: { value: 'https://valid.example/terms' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    const sidebarNav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
    await waitFor(() => expect(sidebarNav.getByText('boarding_enabled_badge')).toBeInTheDocument());
    expect(clientGetMock).toHaveBeenCalledTimes(listCalls);
    await act(async () => {
      refresh.resolve({ data: { domains: [{ domain: 'valid.example', appName: 'Stale app' }] } });
      await refresh.promise;
    });
    expect(screen.queryByText('Stale app')).not.toBeInTheDocument();
    expect(screen.getByLabelText('boarding_url_label')).toHaveValue('valid.example/auth/atpassport');

    // Withdraw domain
    clientPostMock.mockResolvedValueOnce({ data: {} });
    clientGetMock.mockResolvedValueOnce({ data: { domains: [] } });
    fireEvent.click(await screen.findByLabelText('cancel_verification · valid.example'));
    await screen.findByText('withdraw_confirm');
    fireEvent.click(screen.getByRole('button', { name: 'cancel_verification' }));
    await waitFor(() => expect(screen.getByText('empty_domains')).toBeInTheDocument());
    expect(toast.loading).toHaveBeenCalledWith('processing', {
      duration: Infinity,
      dismissible: false,
      closeButton: false,
    });
    expect(toast.success).toHaveBeenCalledWith('success_title', {
      id: 'toast-1',
      description: 'withdraw_success',
      duration: 4000,
      dismissible: true,
      closeButton: true,
    });

    // Logout (manual input view remains open since showManualInput was toggled)
    fireEvent.click(screen.getByRole('button', { name: 'logout' }));
    expect(await screen.findByRole('button', { name: /login_button/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('login_handle')).toHaveFocus());
    expect(deleteStoredSession).toHaveBeenCalledWith('did:plc:mock');
  });

  it('shows the description inside the login card, orders the primary action first, and moves focus when toggling manual input', async () => {
    render(<DeveloperPortal locale="en" />);

    const passportBtn = await screen.findByRole('button', { name: /passport_login/i });
    const description = screen.getByText('description');
    expect(description).toBeInTheDocument();
    const card = passportBtn.closest('section');
    expect(card).not.toBeNull();
    expect(card).toContainElement(description);

    const manualToggle = screen.getByRole('button', { name: 'manual_handle_input' });
    expect(
      passportBtn.compareDocumentPosition(manualToggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(manualToggle);
    await waitFor(() => expect(screen.getByLabelText('login_handle')).toHaveFocus());

    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'manual_handle_input' })).toHaveFocus(),
    );
  });

  it('preserves manual input and restores focus to the login action after an async login failure', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createAuthorizationUrl).mockRejectedValueOnce(new Error('unexpected failure'));

    render(<DeveloperPortal locale="en" />);
    fireEvent.click(await screen.findByRole('button', { name: 'manual_handle_input' }));
    const handleInput = await screen.findByLabelText('login_handle');
    fireEvent.change(handleInput, { target: { value: 'alice.example' } });
    fireEvent.click(screen.getByRole('button', { name: /login_button/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        description: 'login_failed',
        duration: 5000,
      });
    });
    expect(screen.getByLabelText('login_handle')).toHaveValue('alice.example');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /login_button/i })).toHaveFocus(),
    );
    errSpy.mockRestore();
  });

  it('restores focus to the passport login action after logout when manual input was not open', async () => {
    const warmSession = { info: { sub: 'did:plc:warm', aud: 'https://pds.example' } } as any;
    useDeveloperPortalStore.setState({
      authStatus: 'authenticated',
      session: warmSession,
      profile: {
        did: 'did:plc:warm',
        handle: 'warm.example',
        displayName: 'Warm User',
        pdsUrl: 'https://pds.example',
      },
      domains: [],
      domainsForDid: 'did:plc:warm',
      domainsStatus: 'loaded',
    });
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:warm']);
    vi.mocked(getStoredSession).mockReturnValue(warmSession);
    clientGetMock.mockResolvedValue({ data: { domains: [] } });

    render(<DeveloperPortal locale="en" />);
    const logoutBtn = await screen.findByRole('button', { name: 'logout' });
    expect(screen.getAllByText('Warm User')).toHaveLength(1);
    expect(screen.getAllByText('@warm.example')).toHaveLength(1);
    expect(screen.queryByRole('img', { name: /Warm User/i })).not.toBeInTheDocument();

    fireEvent.click(logoutBtn);
    const passportBtn = await screen.findByRole('button', { name: /passport_login/i });
    await waitFor(() => expect(passportBtn).toHaveFocus());
  });

  it('restores stored session, executes OAuth verify, and handles 401 session expiration', async () => {
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice' as any]);
    vi.mocked(getStoredSession).mockReturnValue({ info: { sub: 'did:plc:alice', aud: 'https://pds.example' } } as any);
    vi.mocked(resolveHandle).mockResolvedValue({ did: 'did:plc:alice', handle: 'alice.example', pdsUrl: 'https://pds.example' });
    vi.mocked(getProfile).mockResolvedValue({ did: 'did:plc:alice', handle: 'alice.example', displayName: 'Alice', avatar: 'https://a.png' } as any);
    clientGetMock.mockResolvedValueOnce({ data: { domains: [] } });

    render(<DeveloperPortal locale="en" />);
    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument());

    // OAuth verify flow
    fireEvent.click(screen.getByRole('button', { name: 'new_app_registration' }));
    fireEvent.click(await screen.findByRole('button', { name: /method_oauth/i }));
    clientPostMock.mockResolvedValueOnce({ data: { success: true } });
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{ domain: 'alice.example', isPublic: true, method: 'oauth', status: 'approved', verifiedAt: '2026-12-01T00:00:00Z' }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(await screen.findByRole('heading', { name: 'alice.example' })).toBeInTheDocument();

    // 401 on withdraw triggers logout
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    clientPostMock.mockRejectedValueOnce({ status: 401 });
    const withdrawItem = await screen.findByLabelText('cancel_verification · alice.example');
    await waitFor(() => expect(withdrawItem).not.toHaveAttribute('data-disabled'));
    fireEvent.click(withdrawItem);
    await screen.findByText('withdraw_confirm');
    fireEvent.click(screen.getByRole('button', { name: 'cancel_verification' }));
    expect(await screen.findByRole('button', { name: /passport_login/i })).toBeInTheDocument();
    errSpy.mockRestore();
  });

  it('logs out when stored session is null or throws during restoration', async () => {
    vi.mocked(listStoredSessions).mockReturnValueOnce(['did:plc:missing' as any]);
    vi.mocked(getStoredSession).mockReturnValueOnce(null as any);

    const { unmount } = render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('button', { name: /passport_login/i })).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith('error_title', {
      description: 'session_expired',
      duration: 5000,
    });
    unmount();

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(listStoredSessions).mockReturnValueOnce(['did:plc:corrupt' as any]);
    vi.mocked(getStoredSession).mockImplementationOnce(() => {
      throw new Error('corrupt session');
    });
    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('button', { name: /passport_login/i })).toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('handles FedCM handle selection and OAuth login errors (network and generic)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    requestHandleAssistMock.mockResolvedValueOnce({ username: 'alice.example' });
    vi.mocked(createAuthorizationUrl).mockRejectedValueOnce(new Error('NetworkError while fetching DID'));

    render(<DeveloperPortal locale="en" />);
    fireEvent.click(await screen.findByRole('button', { name: /passport_login/i }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        description: 'login_failed (check_cors_hint)',
        duration: 5000,
      });
    });

    vi.mocked(createAuthorizationUrl).mockRejectedValueOnce(new Error('unexpected failure'));
    fireEvent.click(screen.getByRole('button', { name: 'manual_handle_input' }));
    fireEvent.change(screen.getByLabelText('login_handle'), { target: { value: 'alice.example' } });
    fireEvent.click(screen.getByRole('button', { name: /login_button/i }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        description: 'login_failed',
        duration: 5000,
      });
    });

    vi.mocked(createAuthorizationUrl).mockResolvedValueOnce('https://pds.example/auth' as any);
    fireEvent.click(screen.getByRole('button', { name: /login_button/i }));
    await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith('https://pds.example/auth'));
    errSpy.mockRestore();
  });

  it('handles list fetch errors (generic list_failed and 401 session expiration)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice' as any]);
    vi.mocked(getStoredSession).mockReturnValue({ info: { sub: 'did:plc:alice', aud: 'https://pds.example' } } as any);
    vi.mocked(resolveHandle).mockResolvedValue({ did: 'did:plc:alice', handle: 'alice-new.example', pdsUrl: 'https://pds.example' });
    vi.mocked(getProfile).mockRejectedValueOnce(new Error('bsky down'));
    clientGetMock.mockRejectedValueOnce(new Error('server error'));

    const { unmount } = render(<DeveloperPortal locale="en" />);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        description: 'list_failed',
        duration: 5000,
      });
    });
    unmount();

    vi.mocked(getProfile).mockResolvedValueOnce(null as any);
    clientGetMock.mockRejectedValueOnce({ status: 401 });
    render(<DeveloperPortal locale="en" />);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        description: 'session_expired',
        duration: 5000,
      });
    });
    warnSpy.mockRestore();
  });

  it('handles verify, settings update conflict/401/generic, and withdraw error branches', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice' as any]);
    vi.mocked(getStoredSession).mockReturnValue({ info: { sub: 'did:plc:alice', aud: 'https://pds.example' } } as any);
    vi.mocked(resolveHandle).mockResolvedValue({ did: 'did:plc:alice', handle: 'alice-new.example', pdsUrl: 'https://pds.example' });
    vi.mocked(getProfile).mockResolvedValue({ did: 'did:plc:alice', handle: 'alice.example', displayName: 'Alice' } as any);
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{ domain: 'alice.example', isPublic: true, method: 'oauth', status: 'approved', verifiedAt: '2026-12-01T00:00:00Z' }],
      },
    });

    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('heading', { name: 'alice.example' })).toBeInTheDocument();

    // Update settings -> conflict triggers refresh
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.update#conflict' });
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{ domain: 'alice.example', isPublic: false, method: 'oauth', status: 'approved', verifiedAt: '2026-12-02T00:00:00Z' }],
      },
    });
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'update_conflict',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // Update settings -> unknown error falls back to failed_to_update_settings
    clientPostMock.mockRejectedValueOnce({ message: 'boom' });
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'failed_to_update_settings',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // Update settings -> missing policies for direct sign-in maps to policy_required
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.update#policy_required' });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'policy_required',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // Withdraw -> non-401 error
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.withdraw#forbidden', message: 'Invalid Request' });
    fireEvent.click(await screen.findByLabelText('cancel_verification · alice.example'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'cancel_verification' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'failed',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // File verify -> unreachable_url error
    fireEvent.click(screen.getByRole('button', { name: 'new_app_registration' }));
    fireEvent.click(await screen.findByRole('button', { name: /method_file/i }));
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.submit#unreachable_url' });
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'down.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'unreachable_url',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // OAuth verify -> verification_mismatch error (go back to step 0)
    fireEvent.click(screen.getByRole('button', { name: /step_verify/i }));
    fireEvent.click(await screen.findByRole('button', { name: /method_oauth/i }));
    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.submit#verification_mismatch' });
    const oauthHost = screen.getByLabelText(/domain_to_verify/i) as HTMLInputElement;
    fireEvent.change(oauthHost, { target: { value: `preview.${oauthHost.value}` } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('error_title', {
        id: 'toast-1',
        description: 'verification_mismatch',
        duration: 5000,
        dismissible: true,
        closeButton: true,
      });
    });

    // OAuth verify -> 401 logs out
    clientPostMock.mockRejectedValueOnce({ status: 401 });
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(await screen.findByRole('button', { name: /passport_login/i })).toBeInTheDocument();
    errSpy.mockRestore();
  });

  it('strips iss and login_hint from the URL when a session is already active', async () => {
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:3001',
        host: 'localhost:3001',
        hostname: 'localhost',
        port: '3001',
        protocol: 'http:',
        href: 'http://localhost:3001/en/developers/verify?foo=1&iss=http%3A%2F%2Flocalhost%3A3001&login_hint=alice.example',
        hash: '',
        pathname: '/en/developers/verify',
        search: '?foo=1&iss=http%3A%2F%2Flocalhost%3A3001&login_hint=alice.example',
        assign: vi.fn(),
      },
      configurable: true,
    });
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice']);
    vi.mocked(getStoredSession).mockReturnValue({ info: { sub: 'did:plc:alice', aud: 'https://pds.example' } } as any);
    vi.mocked(resolveHandle).mockResolvedValue({ handle: 'alice.example', pdsUrl: 'https://pds.example' } as any);
    vi.mocked(getProfile).mockResolvedValue(null as any);
    clientGetMock.mockResolvedValue({ data: { domains: [] } });

    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByText('alice.example')).toBeInTheDocument();
    expect(replaceSpy).toHaveBeenCalledWith(window.history.state, '', '/en/developers/verify?foo=1');
    expect(startIfRequestedMock).not.toHaveBeenCalled();
    replaceSpy.mockRestore();
  });

  it('delegates direct sign-in to callback when logged out with iss and login_hint', async () => {
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:3001',
        host: 'localhost:3001',
        hostname: 'localhost',
        port: '3001',
        protocol: 'http:',
        href: 'http://localhost:3001/en/developers/verify?iss=http%3A%2F%2Flocalhost%3A3001&login_hint=alice.example',
        hash: '',
        pathname: '/en/developers/verify',
        search: '?iss=http%3A%2F%2Flocalhost%3A3001&login_hint=alice.example',
        assign: vi.fn(),
      },
      configurable: true,
    });
    startIfRequestedMock.mockReturnValueOnce(true);

    render(<DeveloperPortal locale="en" />);
    await waitFor(() => {
      expect(startIfRequestedMock).toHaveBeenCalledWith({ fallbackUrl: '/en/developers/verify/atpassport/callback' });
    });
    expect(screen.getByText('authenticating_title')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /passport_login/i })).not.toBeInTheDocument();
  });

  it('strips invalid iss and login_hint and renders login UI when startIfRequested throws', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:3001',
        host: 'localhost:3001',
        hostname: 'localhost',
        port: '3001',
        protocol: 'http:',
        href: 'http://localhost:3001/en/developers/verify?iss=https%3A%2F%2Fevil.example&login_hint=alice.example',
        hash: '',
        pathname: '/en/developers/verify',
        search: '?iss=https%3A%2F%2Fevil.example&login_hint=alice.example',
        assign: vi.fn(),
      },
      configurable: true,
    });
    startIfRequestedMock.mockImplementationOnce(() => {
      throw new Error('invalid_callback');
    });

    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('button', { name: /passport_login/i })).toBeInTheDocument();
    expect(replaceSpy).toHaveBeenCalledWith(window.history.state, '', '/en/developers/verify');
    replaceSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('renders immediately from pre-warmed store without re-resolving handle or flashing loader', async () => {
    const warmSession = { info: { sub: 'did:plc:warm', aud: 'https://pds.example' } } as any;
    useDeveloperPortalStore.setState({
      authStatus: 'authenticated',
      session: warmSession,
      profile: {
        did: 'did:plc:warm',
        handle: 'warm.example',
        displayName: 'Warm User',
        pdsUrl: 'https://pds.example',
      },
      domains: [
        {
          domain: 'warm.example',
          status: 'approved',
          verifiedAt: '2026-12-01T00:00:00Z',
          isPublic: true,
          method: 'oauth',
        } as any,
      ],
      domainsForDid: 'did:plc:warm',
      domainsStatus: 'loaded',
    });
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:warm']);
    vi.mocked(getStoredSession).mockReturnValue(warmSession);
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [
          {
            domain: 'warm.example',
            status: 'approved',
            verifiedAt: '2026-12-01T00:00:00Z',
            isPublic: true,
            method: 'oauth',
          },
        ],
      },
    });

    render(<DeveloperPortal locale="en" />);
    expect(screen.getByText('Warm User')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'warm.example' })).toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
    expect(resolveHandle).not.toHaveBeenCalled();
    await waitFor(() => expect(clientGetMock).toHaveBeenCalledTimes(1));
  });

  it('hydrates account bar immediately from localStorage profile cache on direct/Footer visit while domains load', async () => {
    const session = { info: { sub: 'did:plc:passport', aud: 'https://tngl.sh' } } as any;
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:passport']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    useProfileStore.setState({
      profiles: {
        'did:plc:passport': {
          did: 'did:plc:passport',
          handle: 'atpassport.net',
          displayName: '@passport',
          avatar: 'https://cdn.bsky.app/passport.jpg',
        } as any,
      },
      timestamps: { 'did:plc:passport': Date.now() },
    });

    let resolveList!: (value: unknown) => void;
    clientGetMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveList = resolve; }),
    );

    render(<DeveloperPortal locale="en" />);
    expect(screen.getByText('@passport')).toBeInTheDocument();
    expect(screen.getByText('@atpassport.net')).toBeInTheDocument();
    expect(screen.queryByText(/PDS/)).not.toBeInTheDocument();
    expect(screen.getByText('fetching')).toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
    expect(resolveHandle).not.toHaveBeenCalled();

    await act(async () => {
      resolveList({ data: { domains: [] } });
    });
    await waitFor(() => expect(screen.queryByText('fetching')).not.toBeInTheDocument());
  });

  it('fetches OAuth metadata through verify.update dryRun and normalizes XRPC errors', async () => {
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice' as any]);
    vi.mocked(getStoredSession).mockReturnValue({
      info: { sub: 'did:plc:alice', aud: 'https://pds.example' },
    } as any);
    vi.mocked(resolveHandle).mockResolvedValue({
      did: 'did:plc:alice',
      handle: 'alice.example',
      pdsUrl: 'https://pds.example',
    });
    vi.mocked(getProfile).mockResolvedValue({
      did: 'did:plc:alice',
      handle: 'alice.example',
      displayName: 'Alice',
    } as any);
    clientGetMock.mockResolvedValueOnce({
      data: {
        domains: [{
          domain: 'alice.example',
          isPublic: true,
          method: 'oauth',
          status: 'approved',
          verifiedAt: '2026-12-01T00:00:00Z',
        }],
      },
    });
    clientPostMock.mockResolvedValueOnce({
      data: {
        success: true,
        oauthMetadata: {
          oauthClientId: 'https://alice.example/client-metadata.json',
          appName: 'Alice App',
          appUrl: 'https://alice.example',
          privacyPolicyUrl: 'https://alice.example/privacy',
          termsOfServiceUrl: 'https://alice.example/terms',
        },
      },
    });

    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('heading', { name: 'alice.example' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.example/client-metadata.json' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    await waitFor(() => expect(clientPostMock).toHaveBeenCalledWith(
      'net.atpassport.verify.update',
      {
        input: {
          domain: 'alice.example',
          oauthClientId: 'https://alice.example/client-metadata.json',
          dryRun: true,
        },
      },
    ));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();

    clientPostMock.mockRejectedValueOnce({ kind: 'net.atpassport.verify.update#forbidden' });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('forbidden')).toBeInTheDocument();

    clientPostMock.mockResolvedValueOnce({ data: { success: false, error: 'oauth_metadata_invalid' } });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('invalid_oauth_metadata')).toBeInTheDocument();

    clientPostMock.mockResolvedValueOnce({
      status: 403,
      data: { success: false, error: 'Unauthorized or domain not found' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('forbidden')).toBeInTheDocument();

    clientPostMock.mockRejectedValueOnce({ status: 429, error: 'Too many requests' });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('rate_limited')).toBeInTheDocument();

    clientPostMock.mockRejectedValueOnce({ status: 403, error: 'Forbidden' });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('forbidden')).toBeInTheDocument();

    clientPostMock.mockResolvedValueOnce({
      status: 429,
      data: { success: false, error: 'Too many requests' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('rate_limited')).toBeInTheDocument();

    // @atcute/client can return HTTP 401 as a response instead of throwing.
    clientPostMock.mockResolvedValueOnce({ status: 401, data: { success: false, error: 'unauthorized' } });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    await waitFor(() => expect(deleteStoredSession).toHaveBeenCalledWith('did:plc:alice'));
    expect(toast.error).toHaveBeenCalledWith('error_title', {
      description: 'session_expired',
      duration: 5000,
    });
  });

  it('forwards expectedOAuthClientId when saving after a metadata preview', async () => {
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice' as any]);
    vi.mocked(getStoredSession).mockReturnValue({
      info: { sub: 'did:plc:alice', aud: 'https://pds.example' },
    } as any);
    vi.mocked(resolveHandle).mockResolvedValue({
      did: 'did:plc:alice',
      handle: 'alice.example',
      pdsUrl: 'https://pds.example',
    });
    vi.mocked(getProfile).mockResolvedValue({
      did: 'did:plc:alice',
      handle: 'alice.example',
      displayName: 'Alice',
    } as any);
    const domain = {
      domain: 'alice.example',
      isPublic: true,
      method: 'oauth',
      status: 'approved',
      verifiedAt: '2026-12-01T00:00:00Z',
      oauthClientId: 'https://alice.example/client-metadata.json',
    };
    clientGetMock.mockResolvedValueOnce({ data: { domains: [domain] } });
    clientPostMock
      .mockResolvedValueOnce({
        data: {
          success: true,
          oauthMetadata: {
            oauthClientId: 'https://alice.example/client-metadata.json',
            appName: 'Alice App',
            privacyPolicyUrl: 'https://alice.example/privacy',
            termsOfServiceUrl: 'https://alice.example/terms',
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          updatedDomain: { ...domain, verifiedAt: '2026-12-02T00:00:00Z' },
        },
      });

    render(<DeveloperPortal locale="en" />);
    expect(await screen.findByRole('heading', { name: 'alice.example' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(clientPostMock).toHaveBeenLastCalledWith(
      'net.atpassport.verify.update',
      {
        input: {
          domain: 'alice.example',
          syncMetadata: true,
          expectedOAuthClientId: 'https://alice.example/client-metadata.json',
        },
      },
    ));
  });
});
