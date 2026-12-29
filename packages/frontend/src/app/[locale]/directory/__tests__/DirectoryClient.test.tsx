// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { NextIntlClientProvider } from 'next-intl';
import DirectoryClient from '../DirectoryClient';
import enMessages from '../../../../../messages/en.json';
import type { VerifiedDomain } from '@/lib/security';

vi.mock('@/lib/profile-store', () => ({
  useProfileStore: (selector: (s: { profiles: Record<string, unknown>; fetchProfiles: () => Promise<void> }) => unknown) =>
    selector({
      profiles: {},
      fetchProfiles: vi.fn().mockResolvedValue(undefined),
    }),
}));

const sampleDomains: VerifiedDomain[] = [
  {
    domain: 'alpha.example',
    verifiedByDid: 'did:plc:alpha',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
    appName: 'Alpha App',
    appUrl: 'https://alpha.example/home',
    description: 'Microblog client',
    category: 'social',
    boardingUrl: 'https://alpha.example/callback',
    boardingMode: 'postmessage',
    termsOfServiceUrl: 'https://alpha.example/terms',
    privacyPolicyUrl: 'https://alpha.example/privacy',
  },
  {
    domain: 'beta.example',
    verifiedByDid: 'did:plc:beta',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
    appName: 'Beta Tool',
    description: 'Developer helper',
    category: 'tools',
    boardingUrl: 'https://beta.example/post-cb',
    boardingMode: 'post',
    termsOfServiceUrl: 'javascript:alert(1)',
  },
  {
    domain: 'legacy.example',
    verifiedByDid: 'did:plc:legacy',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
  },
];

function renderDirectory() {
  return render(
    <MantineProvider>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DirectoryClient locale="en" initialDomains={sampleDomains} />
      </NextIntlClientProvider>
    </MantineProvider>,
  );
}

describe('DirectoryClient', () => {
  it('links supported apps to /authentication?boarding= and preserves fallback link for legacy domains', () => {
    renderDirectory();

    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.getByText('alpha.example')).toBeInTheDocument();

    const loginLinks = screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(loginLinks).toHaveLength(2);
    expect(loginLinks[0]).toHaveAttribute('href', '/en/authentication?boarding=alpha.example');
    expect(loginLinks[1]).toHaveAttribute('href', '/en/authentication?boarding=beta.example');

    const openLinks = screen.getAllByRole('link', { name: enMessages.Directory.open_app });
    expect(openLinks[0]).toHaveAttribute('href', 'https://alpha.example/home');
    expect(openLinks[2]).toHaveAttribute('href', 'https://legacy.example');
  });

  it('shows valid HTTPS terms of service and privacy policy links and drops unsafe URLs', () => {
    renderDirectory();

    const termsLinks = screen.getAllByRole('link', { name: enMessages.Directory.terms_of_service });
    expect(termsLinks).toHaveLength(1);
    expect(termsLinks[0]).toHaveAttribute('href', 'https://alpha.example/terms');

    const privacyLinks = screen.getAllByRole('link', { name: enMessages.Directory.privacy_policy });
    expect(privacyLinks).toHaveLength(1);
    expect(privacyLinks[0]).toHaveAttribute('href', 'https://alpha.example/privacy');
  });

  it('filters cards by search query', () => {
    renderDirectory();
    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);
    fireEvent.change(search, { target: { value: 'microblog' } });

    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();
  });
});
