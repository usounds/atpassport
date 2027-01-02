// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { redirect } from 'next/navigation';
import AuthPage from '../page';
import { getSessionUuid } from '@/lib/session';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getVerifiedDomainFromDb, verifyDomain, findVerifiedDomainForHostname, type VerifiedDomain } from '@/lib/security';
import { consumeBoardingToken, isAppAccessConfirmed } from '@/lib/app-access';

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
  findVerifiedDomainForHostname: vi.fn(),
  verifyDomain: vi.fn(),
}));

vi.mock('@/lib/app-access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/app-access')>();
  return {
    ...actual,
    consumeBoardingToken: vi.fn(),
    isAppAccessConfirmed: vi.fn(),
  };
});


vi.mock('@/components/AuthAccountList', () => ({
  AuthAccountList: ({
    domain,
    isVerified,
    isLoopback,
    boarding,
    termsOfServiceUrl,
    privacyPolicyUrl,
    appOrigin,
    requiresConfirmation,
    secureCompletion,
    expressLogin,
  }: {
    domain: string;
    isVerified: boolean;
    isLoopback: boolean;
    boarding?: { domain: string; boardingUrl: string } | null;
    termsOfServiceUrl?: string;
    privacyPolicyUrl?: string;
    appOrigin?: string;
    requiresConfirmation?: boolean;
    secureCompletion?: boolean;
    expressLogin?: boolean;
  }) => (
    <div
      data-testid="auth-account-list"
      data-boarding={boarding ? boarding.domain : ''}
      data-terms={termsOfServiceUrl ?? ''}
      data-privacy={privacyPolicyUrl ?? ''}
      data-origin={appOrigin ?? ''}
      data-requires-confirmation={String(requiresConfirmation)}
      data-secure-completion={String(secureCompletion)}
      data-express-login={String(expressLogin)}
    >
      {`${domain}:${isVerified}:${isLoopback}`}
    </div>
  ),
}));

describe('AuthPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(findVerifiedDomainForHostname).mockImplementation(
      async (hostname) => getVerifiedDomainFromDb(hostname),
    );
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(false);
    vi.mocked(consumeBoardingToken).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: 'unverified' });
  });

  it('shows error for missing callback or invalid callback URL', async () => {
    const ui1 = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(ui1);
    expect(
      within(screen.getByRole('alert')).getByRole('heading', { level: 1, name: 'missing_callback' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('auth-account-list')).not.toBeInTheDocument();

    const ui2 = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'http://insecure.example/cb' }),
    });
    rerender(ui2);
    expect(
      within(screen.getByRole('alert')).getByRole('heading', {
        level: 1,
        name: 'Invalid callback URL: HTTPS is required',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('auth-account-list')).not.toBeInTheDocument();

    const ui3 = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'https://user:pass@app.example/cb' }),
    });
    rerender(ui3);
    expect(
      within(screen.getByRole('alert')).getByRole('heading', { level: 1, name: 'Invalid callback URL' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('auth-account-list')).not.toBeInTheDocument();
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
    expect(
      within(screen.getByRole('alert')).getByRole('heading', {
        level: 1,
        name: 'Access denied: This domain is banned.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('auth-account-list')).not.toBeInTheDocument();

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
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('auth-account-list')).toHaveTextContent('sub.app.example:true:false');
  });

  it.each<{ label: string; boarding: string; verifiedEntry?: VerifiedDomain }>([
    { label: 'an invalid boarding domain', boarding: 'not a domain' },
    {
      label: 'a registered domain without a boardingUrl',
      boarding: 'app.example',
      verifiedEntry: {
        domain: 'app.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved',
        verifiedAt: '2026-01-01',
        method: 'oauth',
      },
    },
    {
      label: 'a registered domain with an unparseable boardingUrl',
      boarding: 'app.example',
      verifiedEntry: {
        domain: 'app.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved',
        verifiedAt: '2026-01-01',
        method: 'oauth',
        boardingUrl: 'not-a-url',
      },
    },
    {
      label: 'a registered domain with a non-http boardingUrl origin',
      boarding: 'app.example',
      verifiedEntry: {
        domain: 'app.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved',
        verifiedAt: '2026-01-01',
        method: 'oauth',
        boardingUrl: 'ftp://app.example/cb',
      },
    },
  ])('shows missing_callback for $label', async ({ boarding, verifiedEntry }) => {
    if (verifiedEntry) {
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(verifiedEntry);
    }

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ boarding }),
    });
    render(ui);

    expect(
      within(screen.getByRole('alert')).getByRole('heading', { level: 1, name: 'missing_callback' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('auth-account-list')).not.toBeInTheDocument();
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

  function mockDirectLoginSession(expressLogin = false) {
    vi.mocked(getSessionUuid).mockResolvedValue('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
      associations: [{ uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' }],
      expressLogin,
      expressTargetDid: null,
      expressDelay: 'normal',
    });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: 'app.example',
      verifiedByDid: 'did:plc:owner',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
      boardingUrl: 'https://app.example/callback',
    });
  }

  it('auto-redirects only after validating and consuming a bound one-time boarding token', async () => {
    mockDirectLoginSession();
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(consumeBoardingToken).mockResolvedValue({
      targetDid: 'did:plc:1',
      registeredCallbackUrl: 'https://app.example/callback',
      appOrigin: 'https://app.example',
    });
    const token = 'a'.repeat(43);

    await expect(
      AuthPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({
          callback: 'https://app.example/callback?returnTo=%2Fhome',
          atpstate: 'atpstate-xyz',
          login_hint: 'alice.bsky.social',
          boarding_token: token,
        }),
      }),
    ).rejects.toThrow(/NEXT_REDIRECT:https:\/\/app\.example\/callback\?/);

    expect(consumeBoardingToken).toHaveBeenCalledWith({
      uuid: 'uuid-1',
      token,
      targetDid: 'did:plc:1',
      targetHandle: 'alice.bsky.social',
      targetPdsUrl: 'https://bsky.social',
      callback: 'https://app.example/callback?returnTo=%2Fhome',
    });
    const redirectTarget = vi.mocked(redirect).mock.calls[0][0] as string;
    expect(redirectTarget).toContain('returnTo=%2Fhome');
    expect(redirectTarget).toContain('username=alice.bsky.social');
    expect(redirectTarget).toContain('did=did%3Aplc%3A1');
    expect(redirectTarget).toContain('atpstate=atpstate-xyz');
  });

  it('requires first-use confirmation and disables Express without a confirmation record or token', async () => {
    mockDirectLoginSession(true);

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/callback',
        atpstate: 'arbitrary-state',
        login_hint: 'alice.bsky.social',
      }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
    expect(consumeBoardingToken).not.toHaveBeenCalled();
    const list = screen.getByTestId('auth-account-list');
    expect(list).toHaveAttribute('data-requires-confirmation', 'true');
    expect(list).toHaveAttribute('data-express-login', 'false');
    expect(list).toHaveAttribute('data-origin', 'https://app.example');
  });

  it('falls back to manual selection for a confirmed origin when an old SDK omits the token', async () => {
    mockDirectLoginSession(true);
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/callback',
        atpstate: 'arbitrary-state',
        login_hint: 'alice.bsky.social',
      }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
    const list = screen.getByTestId('auth-account-list');
    expect(list).toHaveAttribute('data-requires-confirmation', 'false');
    expect(list).toHaveAttribute('data-express-login', 'false');
    expect(list).toHaveAttribute('data-secure-completion', 'true');
  });

  it.each(['expired', 'reused', 'invalid'])('does not auto-select for a %s token', async () => {
    mockDirectLoginSession(true);
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(consumeBoardingToken).mockResolvedValue(null);

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/callback',
        atpstate: 'atpstate-xyz',
        login_hint: 'alice.bsky.social',
        boarding_token: 'b'.repeat(43),
      }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId('auth-account-list')).toHaveAttribute('data-express-login', 'false');
  });

  it('auto-redirects a valid parent token when an exact child registration uses another callback path', async () => {
    mockDirectLoginSession();
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: 'app.example.com',
      verifiedByDid: 'did:plc:child',
      status: 'approved',
      verifiedAt: '2026-01-01',
      method: 'oauth',
      boardingUrl: 'https://app.example.com/child-callback',
    });
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(consumeBoardingToken).mockResolvedValue({
      targetDid: 'did:plc:1',
      registeredCallbackUrl: 'https://app.example.com/parent-callback',
      appOrigin: 'https://app.example.com',
    });
    const token = 'f'.repeat(43);

    await expect(
      AuthPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({
          callback: 'https://app.example.com/parent-callback',
          atpstate: 'atpstate-parent',
          login_hint: 'alice.bsky.social',
          boarding_token: token,
        }),
      }),
    ).rejects.toThrow(/NEXT_REDIRECT:https:\/\/app\.example\.com\/parent-callback\?/);

    expect(consumeBoardingToken).toHaveBeenCalledWith({
      uuid: 'uuid-1',
      token,
      targetDid: 'did:plc:1',
      targetHandle: 'alice.bsky.social',
      targetPdsUrl: 'https://bsky.social',
      callback: 'https://app.example.com/parent-callback',
    });
  });

  it('consumes a bound token for a registered loopback callback without a domain lookup', async () => {
    mockDirectLoginSession();
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(consumeBoardingToken).mockResolvedValue({
      targetDid: 'did:plc:1',
      registeredCallbackUrl: 'http://127.0.0.1:4199/callback',
      appOrigin: 'http://127.0.0.1:4199',
    });
    const token = 'd'.repeat(43);

    await expect(
      AuthPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({
          callback: 'http://127.0.0.1:4199/callback?returnTo=%2Fhome',
          atpstate: 'atpstate-loopback',
          login_hint: 'alice.bsky.social',
          boarding_token: token,
        }),
      }),
    ).rejects.toThrow(/NEXT_REDIRECT:http:\/\/127\.0\.0\.1:4199\/callback\?/);

    expect(consumeBoardingToken).toHaveBeenCalledWith({
      uuid: 'uuid-1',
      token,
      targetDid: 'did:plc:1',
      targetHandle: 'alice.bsky.social',
      targetPdsUrl: 'https://bsky.social',
      callback: 'http://127.0.0.1:4199/callback?returnTo=%2Fhome',
    });
  });

  it('does not auto-select when transactional token consumption rejects a modified callback', async () => {
    mockDirectLoginSession();
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(consumeBoardingToken).mockResolvedValue(null);

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/other-callback',
        atpstate: 'atpstate-xyz',
        login_hint: 'alice.bsky.social',
        boarding_token: 'c'.repeat(43),
      }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
    expect(consumeBoardingToken).toHaveBeenCalledWith({
      uuid: 'uuid-1',
      token: 'c'.repeat(43),
      targetDid: 'did:plc:1',
      targetHandle: 'alice.bsky.social',
      targetPdsUrl: 'https://bsky.social',
      callback: 'https://app.example/other-callback',
    });
  });

  it('does not redirect for a login hint when atpstate is missing', async () => {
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
      method: 'oauth', boardingUrl: 'https://app.example/callback',
    });

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ callback: 'https://app.example/callback', login_hint: 'alice.bsky.social' }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
  });

  it('renders the normal account chooser when the hinted account is absent', async () => {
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
      method: 'oauth', boardingUrl: 'https://app.example/callback',
    });

    const ui = await AuthPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({
        callback: 'https://app.example/callback',
        atpstate: 'atpstate-xyz', login_hint: 'unknown.example',
      }),
    });
    render(ui);

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId('auth-account-list')).toHaveTextContent('app.example:true:false');
  });
});
