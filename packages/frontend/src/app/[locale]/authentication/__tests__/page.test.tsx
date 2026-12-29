// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import { redirect } from 'next/navigation';
import AuthPage from '../page';
import { getSessionUuid } from '@/lib/session';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getVerifiedDomainFromDb, verifyDomain } from '@/lib/security';
import { consumeBoardingIntent } from '@/lib/boarding';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('@/lib/session', () => ({
  getSessionUuid: vi.fn(),
}));

vi.mock('@/lib/models', () => ({
  getSessionAssociationsAndSettings: vi.fn(),
}));

vi.mock('@/lib/security', () => ({
  getVerifiedDomainFromDb: vi.fn(),
  verifyDomain: vi.fn(),
}));

vi.mock('@/lib/boarding', () => ({
  consumeBoardingIntent: vi.fn(),
}));

vi.mock('@/components/AuthAccountList', () => ({
  AuthAccountList: ({
    domain,
    isVerified,
    isLoopback,
    boarding,
    termsOfServiceUrl,
    privacyPolicyUrl,
  }: {
    domain: string;
    isVerified: boolean;
    isLoopback: boolean;
    boarding?: { domain: string; boardingUrl: string } | null;
    termsOfServiceUrl?: string;
    privacyPolicyUrl?: string;
  }) => (
    <div
      data-testid="auth-account-list"
      data-boarding={boarding ? boarding.domain : ''}
      data-terms={termsOfServiceUrl ?? ''}
      data-privacy={privacyPolicyUrl ?? ''}
    >
      {`${domain}:${isVerified}:${isLoopback}`}
    </div>
  ),
}));

describe('AuthPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(consumeBoardingIntent).mockResolvedValue(null);
  });

  it('shows error for missing callback or invalid callback URL', async () => {
    const ui1 = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(ui1);
    expect(screen.getByText('missing_callback')).toBeInTheDocument();

    const ui2 = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'http://insecure.example/cb' }),
    });
    rerender(ui2);
    expect(screen.getByText(/HTTPS is required/i)).toBeInTheDocument();
  });

  it('blocks banned domains and renders AuthAccountList for verified or loopback domains', async () => {
    vi.mocked(getSessionUuid).mockResolvedValue('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin: false,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValueOnce({ verified: false, reason: 'banned' });

    const bannedUi = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'https://banned.example/cb' }),
    });
    const { rerender } = render(bannedUi);
    expect(screen.getByText(/Access denied/i)).toBeInTheDocument();

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: 'app.example',
      verifiedByDid: 'did:plc:1',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
    });
    const okUi = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'https://sub.app.example/cb', return_errors: '1', atpstate: 'st' }),
    });
    rerender(okUi);
    expect(screen.getByTestId('auth-account-list')).toHaveTextContent('sub.app.example:true:false');
  });

  it('supports ?boarding=<domain> and forwards legal links to AuthAccountList', async () => {
    vi.mocked(getSessionUuid).mockResolvedValue('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin: false,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: 'app.example',
      verifiedByDid: 'did:plc:1',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
      boardingUrl: 'https://app.example/auth/atpassport',
      termsOfServiceUrl: 'https://app.example/terms',
      privacyPolicyUrl: 'https://app.example/privacy',
    });

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ boarding: 'app.example' }),
    });
    render(ui);

    const list = screen.getByTestId('auth-account-list');
    expect(list).toHaveTextContent('app.example:true:false');
    expect(list).toHaveAttribute('data-boarding', 'app.example');
    expect(list).toHaveAttribute('data-terms', 'https://app.example/terms');
    expect(list).toHaveAttribute('data-privacy', 'https://app.example/privacy');
  });

  it('consumes a matching boarding intent and auto-redirects to the RP callback with atpstate', async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValueOnce({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin: false,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: 'app.example',
      verifiedByDid: 'did:plc:owner',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
    });
    vi.mocked(consumeBoardingIntent).mockResolvedValueOnce({
      did: 'did:plc:1',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });

    await expect(
      AuthPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({
          callback: 'https://app.example/callback?returnTo=%2Fhome',
          atpstate: 'atpstate-xyz',
        }),
      }),
    ).rejects.toThrow(/NEXT_REDIRECT:https:\/\/app\.example\/callback\?/);

    expect(consumeBoardingIntent).toHaveBeenCalledWith('uuid-1', 'app.example');
    const redirectTarget = vi.mocked(redirect).mock.calls[0][0] as string;
    expect(redirectTarget).toContain('returnTo=%2Fhome');
    expect(redirectTarget).toContain('username=alice.bsky.social');
    expect(redirectTarget).toContain('did=did%3Aplc%3A1');
    expect(redirectTarget).toContain('atpstate=atpstate-xyz');
  });

  it('does not consume a boarding intent when atpstate is missing', async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValueOnce({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin: false,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: 'app.example',
      verifiedByDid: 'did:plc:owner',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
    });

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'https://app.example/callback' }),
    });
    render(ui);

    expect(consumeBoardingIntent).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('renders the normal account chooser when no server-side boarding intent exists', async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValueOnce({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin: false,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: 'app.example',
      verifiedByDid: 'did:plc:owner',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
    });
    vi.mocked(consumeBoardingIntent).mockResolvedValueOnce(null);

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/callback',
        atpstate: 'atpstate-xyz',
      }),
    });
    render(ui);

    expect(consumeBoardingIntent).toHaveBeenCalledWith('uuid-1', 'app.example');
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId('auth-account-list')).toHaveTextContent('app.example:true:false');
  });
});
