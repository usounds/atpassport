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
  normalizeAppOrigin: (value: string) => {
    try {
      const url = new URL(value);
      if (url.username || url.password) return null;
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
    } catch {
      return null;
    }
  },
}));

vi.mock('../AddHandleClient', () => ({
  AddHandleClient: ({
    handle,
    isAlreadyRegistered,
    needsConsent,
    appOrigin,
    isVerified,
    requiresConfirmation,
  }: {
    handle: string;
    isAlreadyRegistered: boolean;
    needsConsent: boolean;
    appOrigin?: string;
    isVerified?: boolean;
    requiresConfirmation?: boolean;
  }) => (
    <div
      data-testid="add-handle-client"
      data-app-origin={appOrigin}
      data-is-verified={String(isVerified)}
      data-requires-confirmation={String(requiresConfirmation)}
    >
      {`${handle}:${isAlreadyRegistered}:${needsConsent}`}
    </div>
  ),
}));

describe('AddPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: 'unverified' });
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(false);
    vi.mocked(getProfile).mockResolvedValue(null);
  });

  it('handles missing handle, invalid callback, and unresolved handle', async () => {
    const missingUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(missingUi);
    expect(screen.getByText('invalid_handle')).toBeInTheDocument();

    const badCbUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social', callback: 'http://bad.example/cb' }),
    });
    rerender(badCbUi);
    expect(screen.getByText(/HTTPS is required/i)).toBeInTheDocument();

    vi.mocked(resolveIdentity).mockResolvedValueOnce(null);
    const unresolvedUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'unknown.example' }),
    });
    rerender(unresolvedUi);
    expect(screen.getByText('invalid_handle')).toBeInTheDocument();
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

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByTestId('add-handle-client')).toHaveTextContent('alice.bsky.social:true:false');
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
    expect(unconfirmed).toHaveAttribute('data-app-origin', 'https://app.example');
    expect(unconfirmed).toHaveAttribute('data-is-verified', 'true');
    expect(unconfirmed).toHaveAttribute('data-requires-confirmation', 'true');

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
