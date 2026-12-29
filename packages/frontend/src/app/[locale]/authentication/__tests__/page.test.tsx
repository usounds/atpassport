// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import AuthPage from '../page';
import { getSessionUuid } from '@/lib/session';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getVerifiedDomainFromDb, verifyDomain } from '@/lib/security';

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
    boarding?: { domain: string; boardingUrl: string; mode: string } | null;
    termsOfServiceUrl?: string;
    privacyPolicyUrl?: string;
  }) => (
    <div
      data-testid="auth-account-list"
      data-boarding={boarding ? `${boarding.domain}:${boarding.mode}` : ''}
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
      boardingUrl: 'https://app.example/callback',
      boardingMode: 'post',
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
    expect(list).toHaveAttribute('data-boarding', 'app.example:post');
    expect(list).toHaveAttribute('data-terms', 'https://app.example/terms');
    expect(list).toHaveAttribute('data-privacy', 'https://app.example/privacy');
  });
});
