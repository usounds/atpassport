// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@/test/utils';
import { DeveloperLoginClient } from '../DeveloperLoginClient';
import { CallbackHandler } from '../callback/CallbackHandler';
import { PassportCallbackHandler } from '../atpassport/callback/PassportCallbackHandler';
import {
  resetDeveloperPortalStore,
  useDeveloperPortalStore,
} from '@/lib/developer-portal-store';
import { initOAuth } from '@/lib/oauth';
import {
  AuthorizationError,
  createAuthorizationUrl,
  deleteStoredSession,
  finalizeAuthorization,
  getStoredSession,
  listStoredSessions,
} from '@atcute/oauth-browser-client';

const replaceMock = vi.fn();
const refreshMock = vi.fn();
const startIfRequestedMock = vi.fn(() => false);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
}));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

vi.mock('@/lib/oauth', () => ({
  initOAuth: vi.fn(),
}));

vi.mock('@atpassport/client/core', () => ({
  AtPassport: class {
    startIfRequested = startIfRequestedMock;
  },
}));

vi.mock('@atcute/oauth-browser-client', () => ({
  AuthorizationError: class AuthorizationError extends Error {
    error: string;
    description?: string;
    constructor(error: string, description?: string) {
      super(description || error);
      this.name = 'AuthorizationError';
      this.error = error;
      this.description = description;
    }
  },
  createAuthorizationUrl: vi.fn(),
  deleteStoredSession: vi.fn(),
  finalizeAuthorization: vi.fn(),
  getStoredSession: vi.fn(),
  listStoredSessions: vi.fn(() => []),
}));

vi.mock('@/lib/actions', () => ({
  registerHandle: vi.fn(),
  initializeSession: vi.fn(),
  resolveHandle: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/atproto', () => ({
  getProfile: vi.fn().mockResolvedValue(null),
}));

describe('Developer verify client components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDeveloperPortalStore();
    startIfRequestedMock.mockReset();
    startIfRequestedMock.mockReturnValue(false);
    vi.mocked(createAuthorizationUrl).mockReset();
    vi.mocked(deleteStoredSession).mockReset();
    vi.mocked(finalizeAuthorization).mockReset();
    vi.mocked(getStoredSession).mockReset();
    vi.mocked(listStoredSessions).mockReset();
    vi.mocked(listStoredSessions).mockReturnValue([]);
    window.history.replaceState(null, '', '/en/developers/verify');
  });

  it('renders DeveloperLoginClient and checks callback on mount', () => {
    render(<DeveloperLoginClient />);
    expect(screen.getByText('auth_required')).toBeInTheDocument();
  });

  it('renders OAuth-only CallbackHandler and redirects back when hash is absent', async () => {
    render(<CallbackHandler locale="en" />);
    expect(screen.getByText('authenticating_title')).toBeInTheDocument();

    await waitFor(() => {
      expect(initOAuth).toHaveBeenCalledWith(`${window.location.origin}/en/developers/verify/callback`);
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });
    expect(finalizeAuthorization).not.toHaveBeenCalled();
  });

  it('finalizes OAuth authorization when hash contains state and removes stale sessions', async () => {
    window.history.replaceState(null, '', '/en/developers/verify/callback#state=s1&code=c1');
    useDeveloperPortalStore.setState({
      authStatus: 'authenticated',
      session: { info: { sub: 'did:plc:old', aud: 'https://pds.example' } } as any,
      profile: {
        did: 'did:plc:old',
        handle: 'old.example',
        displayName: 'Old User',
        pdsUrl: 'https://pds.example',
      },
    });
    const newSession = { info: { sub: 'did:plc:new', aud: 'https://pds.example' } } as any;
    vi.mocked(listStoredSessions)
      .mockReturnValueOnce(['did:plc:old', 'did:plc:new'])
      .mockReturnValueOnce(['did:plc:new']);
    vi.mocked(getStoredSession).mockReturnValue(newSession);
    vi.mocked(finalizeAuthorization).mockResolvedValueOnce({
      session: newSession,
    } as any);

    render(<CallbackHandler locale="en" />);
    await waitFor(() => {
      expect(finalizeAuthorization).toHaveBeenCalledTimes(1);
      expect(deleteStoredSession).toHaveBeenCalledTimes(1);
      expect(deleteStoredSession).toHaveBeenCalledWith('did:plc:old');
      expect(deleteStoredSession).not.toHaveBeenCalledWith('did:plc:new');
      expect(useDeveloperPortalStore.getState().session?.info.sub).toBe('did:plc:new');
      expect(useDeveloperPortalStore.getState().profile?.did).not.toBe('did:plc:old');
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });
  });

  it('redirects cleanly without console.error when user rejects OAuth authorization', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    window.history.replaceState(
      null,
      '',
      '/en/developers/verify/callback#error=access_denied&error_description=The+user+rejected+the+request&state=s1',
    );
    vi.mocked(finalizeAuthorization).mockRejectedValueOnce(
      new AuthorizationError('access_denied', 'The user rejected the request'),
    );

    render(<CallbackHandler locale="en" />);
    await waitFor(() => {
      expect(finalizeAuthorization).toHaveBeenCalledTimes(1);
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('logs console.error for unexpected OAuth callback failures and still redirects', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    window.history.replaceState(null, '', '/en/developers/verify/callback#state=s1&code=c1');
    vi.mocked(finalizeAuthorization).mockRejectedValueOnce(new Error('network_failure'));

    render(<CallbackHandler locale="en" />);
    await waitFor(() => {
      expect(finalizeAuthorization).toHaveBeenCalledTimes(1);
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });
    expect(errSpy).toHaveBeenCalledWith('OAuth callback failed:', expect.any(Error));
    errSpy.mockRestore();
  });

  it('starts OAuth authorization on PassportCallbackHandler when parsedHandle is valid', async () => {
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      value: {
        origin: originalLocation.origin,
        protocol: originalLocation.protocol,
        href: `${originalLocation.origin}/en/developers/verify/atpassport/callback`,
        hash: '',
        pathname: '/en/developers/verify/atpassport/callback',
        search: '',
        assign: assignMock,
      },
      configurable: true,
    });
    vi.mocked(createAuthorizationUrl).mockResolvedValueOnce('https://pds.example/oauth' as any);

    try {
      render(<PassportCallbackHandler locale="en" parsedHandle="alice.bsky.social" />);
      await waitFor(() => {
        expect(initOAuth).toHaveBeenCalledWith(`${originalLocation.origin}/en/developers/verify/callback`);
        expect(createAuthorizationUrl).toHaveBeenCalledWith(expect.objectContaining({
          target: { type: 'account', identifier: 'alice.bsky.social' },
        }));
        expect(assignMock).toHaveBeenCalledWith('https://pds.example/oauth');
      });
      expect(replaceMock).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', {
        value: originalLocation,
        configurable: true,
      });
    }
  });

  it('starts direct sign-in on PassportCallbackHandler when iss and login_hint are present', async () => {
    window.history.replaceState(
      null,
      '',
      `/en/developers/verify/atpassport/callback?iss=${encodeURIComponent(window.location.origin)}&login_hint=alice.example`,
    );
    startIfRequestedMock.mockReturnValueOnce(true);

    render(<PassportCallbackHandler locale="en" parsedHandle={null} />);
    await waitFor(() => {
      expect(initOAuth).toHaveBeenCalledWith(`${window.location.origin}/en/developers/verify/callback`);
      expect(startIfRequestedMock).toHaveBeenCalledTimes(1);
    });
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('redirects back to verify when PassportCallbackHandler encounters invalid iss parameters or no params', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.history.replaceState(null, '', '/en/developers/verify/atpassport/callback?iss=https%3A%2F%2Fevil.example');
    startIfRequestedMock.mockImplementationOnce(() => {
      throw new Error('invalid_callback');
    });

    const { rerender } = render(<PassportCallbackHandler locale="en" parsedHandle={null} />);
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });

    replaceMock.mockClear();
    window.history.replaceState(null, '', '/en/developers/verify/atpassport/callback');
    rerender(<PassportCallbackHandler locale="en" parsedHandle="invalid handle" />);
    warnSpy.mockRestore();
  });
});
