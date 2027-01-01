// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import AddPage from '../page';
import { resolveIdentity } from '@/lib/atproto-server';
import { getSessionUuid } from '@/lib/session';
import { getAssociations } from '@/lib/models';
import { getProfile } from '@/lib/atproto';
import { findVerifiedDomainForHostname, verifyDomain } from '@/lib/security';
import { isAppAccessConfirmed, normalizeAppOrigin } from '@/lib/app-access';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('@/lib/atproto-server', () => ({
  resolveIdentity: vi.fn(),
}));

vi.mock('@/lib/session', () => ({
  getSessionUuid: vi.fn(),
}));

vi.mock('@/lib/models', () => ({
  getAssociations: vi.fn(),
}));

vi.mock('@/lib/atproto', () => ({
  getProfile: vi.fn(),
}));

vi.mock('@/lib/security', () => ({
  findVerifiedDomainForHostname: vi.fn(),
  verifyDomain: vi.fn(),
}));

vi.mock('@/lib/app-access', () => ({
  isAppAccessConfirmed: vi.fn(),
  normalizeAppOrigin: vi.fn(),
}));

vi.mock('../AddHandleClient', () => ({
  AddHandleClient: ({
    handle,
    isAlreadyRegistered,
    needsConsent,
    appOrigin,
    isVerified,
    requiresConfirmation,
    cancelUrl,
  }: {
    handle: string;
    isAlreadyRegistered: boolean;
    needsConsent: boolean;
    appOrigin?: string;
    isVerified?: boolean;
    requiresConfirmation?: boolean;
    cancelUrl?: string | null;
  }) => (
    <div
      data-testid="add-handle-client"
      data-app-origin={appOrigin ?? ''}
      data-is-verified={String(isVerified)}
      data-requires-confirmation={String(requiresConfirmation)}
      data-cancel-url={cancelUrl ?? ''}
    >
      {`${handle}:${isAlreadyRegistered}:${needsConsent}`}
    </div>
  ),
}));

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

describe('AddPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveIdentity).mockReset();
    vi.mocked(getSessionUuid).mockReset();
    vi.mocked(getAssociations).mockReset().mockResolvedValue([]);
    vi.mocked(getProfile).mockReset().mockResolvedValue(null);
    vi.mocked(findVerifiedDomainForHostname).mockReset().mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReset().mockReturnValue({ verified: false, reason: 'unverified' });
    vi.mocked(isAppAccessConfirmed).mockReset().mockResolvedValue(false);
    vi.mocked(normalizeAppOrigin).mockReset().mockImplementation(normalizeOrigin);
  });

  it('renders the refreshed shell heading and a destructive alert for missing, invalid callback, and unresolved handles', async () => {
    const missingUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(missingUi);
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('invalid_handle');
    expect(screen.queryByTestId('add-handle-client')).not.toBeInTheDocument();
    expect(screen.queryByText('description')).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();

    const badCbUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social', callback: 'http://bad.example/cb' }),
    });
    rerender(badCbUi);
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/HTTPS is required/i);
    expect(screen.queryByTestId('add-handle-client')).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();

    vi.mocked(resolveIdentity).mockResolvedValueOnce(null);
    const unresolvedUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'unknown.example' }),
    });
    rerender(unresolvedUi);
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('invalid_handle');
    expect(screen.queryByTestId('add-handle-client')).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('rejects the callback when normalizeAppOrigin returns null once', async () => {
    vi.mocked(normalizeAppOrigin).mockReturnValueOnce(null);

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        handle: 'alice.bsky.social',
        callback: 'https://app.example/cb',
        atpstate: 'st',
      }),
    });
    render(ui);

    expect(normalizeAppOrigin).toHaveBeenCalledTimes(1);
    expect(normalizeAppOrigin).toHaveBeenCalledWith('https://app.example/cb');
    expect(resolveIdentity).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid callback URL');
    expect(screen.queryByTestId('add-handle-client')).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('renders a destructive alert when the callback domain is banned', async () => {
    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });
    vi.mocked(verifyDomain).mockReturnValueOnce({ verified: false, reason: 'banned' });

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        handle: 'alice.bsky.social',
        callback: 'https://app.example/cb',
        atpstate: 'st',
      }),
    });
    render(ui);

    expect(verifyDomain).toHaveBeenCalledWith('app.example', []);
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Access denied: This domain is banned.');
    expect(screen.queryByTestId('add-handle-client')).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('renders resolved profile and AddHandleClient', async () => {
    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: 'uuid-1', did: 'did:plc:alice', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' },
    ]);
    vi.mocked(getProfile).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      displayName: 'Alice',
    } as any);

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social', callback: 'https://app.example/cb', atpstate: 'st' }),
    });
    render(ui);

    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByText('Alice', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social', { selector: 'bdi' })).toBeInTheDocument();
    const client = screen.getByTestId('add-handle-client');
    expect(client).toHaveTextContent('alice.bsky.social:true:false');
    expect(client).toHaveAttribute('data-app-origin', 'https://app.example');
    expect(client).toHaveAttribute('data-is-verified', 'false');
    expect(client).toHaveAttribute('data-requires-confirmation', 'false');
    expect(client).toHaveAttribute('data-cancel-url', '');
  });

  it('falls back to the handle for the display name when the profile is missing', async () => {
    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social' }),
    });
    const { unmount } = render(ui);
    expect(screen.getByText('alice.bsky.social', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social', { selector: 'bdi' })).toBeInTheDocument();
    expect(screen.getByTestId('add-handle-client')).toHaveTextContent('alice.bsky.social:false:true');
    unmount();

    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:fallback',
      handle: undefined,
      pdsUrl: 'https://bsky.social',
    });
    const fallbackUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'fallback.bsky.social' }),
    });
    render(fallbackUi);
    expect(screen.getByText('fallback.bsky.social', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('@fallback.bsky.social', { selector: 'bdi' })).toBeInTheDocument();
    expect(screen.getByTestId('add-handle-client')).toHaveTextContent('fallback.bsky.social:false:true');
  });

  it('passes cancelUrl only when the client opted in to error callbacks', async () => {
    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        handle: 'alice.bsky.social',
        callback: 'https://app.example/cb',
        atpstate: 'st',
        return_errors: '1',
      }),
    });
    render(ui);

    expect(screen.getByTestId('add-handle-client')).toHaveAttribute(
      'data-cancel-url',
      'https://app.example/cb?error=access_denied&atpstate=st',
    );
  });

  it('computes origin disclosure and first-use confirmation for verified callback apps', async () => {
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });
    vi.mocked(getSessionUuid).mockResolvedValue('uuid-1');
    vi.mocked(getAssociations).mockResolvedValue([]);
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue({
      domain: 'app.example',
      verifiedByDid: 'did:plc:owner',
      status: 'approved',
      verifiedAt: 'now',
      method: 'oauth',
      boardingUrl: 'https://app.example/callback',
    });
    vi.mocked(isAppAccessConfirmed).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const unconfirmedUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        handle: 'alice.bsky.social',
        callback: 'https://app.example/callback',
        atpstate: 'st',
      }),
    });
    const { rerender } = render(unconfirmedUi);
    const unconfirmed = screen.getByTestId('add-handle-client');
    expect(unconfirmed).toHaveTextContent('alice.bsky.social:false:true');
    expect(unconfirmed).toHaveAttribute('data-app-origin', 'https://app.example');
    expect(unconfirmed).toHaveAttribute('data-is-verified', 'true');
    expect(unconfirmed).toHaveAttribute('data-requires-confirmation', 'true');
    expect(unconfirmed).toHaveAttribute('data-cancel-url', '');

    const confirmedUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        handle: 'alice.bsky.social',
        callback: 'https://app.example/callback',
        atpstate: 'st',
      }),
    });
    rerender(confirmedUi);
    expect(screen.getByTestId('add-handle-client')).toHaveAttribute('data-requires-confirmation', 'false');
    expect(isAppAccessConfirmed).toHaveBeenCalledWith('uuid-1', 'https://app.example');
  });
});
