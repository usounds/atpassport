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

function renderDirectory(locale = 'en', domains = sampleDomains) {
  return render(
    <MantineProvider>
      <NextIntlClientProvider locale={locale} messages={enMessages}>
        <DirectoryClient locale={locale} initialDomains={domains} />
      </NextIntlClientProvider>
    </MantineProvider>,
  );
}

describe('DirectoryClient', () => {
  it('links supported apps to /authentication?boarding= and preserves fallback link for legacy domains', () => {
    renderDirectory();

    expect(screen.getByRole('link', { name: 'Alpha App' })).toHaveAttribute('href', 'https://alpha.example/home');
    expect(screen.getByRole('link', { name: 'Beta Tool' })).toHaveAttribute('href', 'https://beta.example');
    expect(screen.getByRole('link', { name: 'legacy.example' })).toHaveAttribute('href', 'https://legacy.example');
    expect(screen.getByText('alpha.example')).toBeInTheDocument();

    const loginLinks = screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(loginLinks).toHaveLength(2);
    expect(loginLinks[0]).toHaveAttribute('href', '/en/authentication?boarding=alpha.example');
    expect(loginLinks[1]).toHaveAttribute('href', '/en/authentication?boarding=beta.example');

    const openLinks = screen.getAllByRole('link', { name: enMessages.Directory.open_app });
    expect(openLinks).toHaveLength(1);
    expect(openLinks[0]).toHaveAttribute('href', 'https://legacy.example');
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

  it('renders cdn.bsky.app app icons and ignores unsafe icon hosts', () => {
    const validIcon = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:alpha/icon@jpeg';
    const domains: VerifiedDomain[] = [
      { ...sampleDomains[0], atstoreIconUrl: validIcon },
      { ...sampleDomains[1], atstoreIconUrl: 'https://evil.example/icon.png' },
    ];
    const { container } = renderDirectory('en', domains);
    const images = Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(images).toContain(validIcon);
    expect(images).not.toContain('https://evil.example/icon.png');
  });

  it('prefers atstoreFullDescription when managed, preserves manual override, and applies locale-aware text', () => {
    const localizedDomain: VerifiedDomain = {
      ...sampleDomains[0],
      description: '伏せ字ツール',
      atstoreDescription: '伏せ字ツール',
      atstoreFullDescription: 'SkyblurはBlueskyの投稿を伏せ字にできるツールです。',
      atstoreLocalized: {
        en: {
          name: 'Skyblur EN',
          description: 'Spoiler tool',
          fullDescription: 'Full English spoiler protection details.',
        },
      },
    };
    const manualDomain: VerifiedDomain = {
      ...sampleDomains[1],
      description: 'Custom manual summary',
      atstoreDescription: 'Old catalog summary',
      atstoreFullDescription: 'Should not override manual description.',
    };

    const jaView = renderDirectory('ja', [localizedDomain, manualDomain]);
    expect(screen.getByText('SkyblurはBlueskyの投稿を伏せ字にできるツールです。')).toBeInTheDocument();
    expect(screen.getByText('Custom manual summary')).toBeInTheDocument();
    expect(screen.queryByText('Should not override manual description.')).toBeNull();
    jaView.unmount();

    const enView = renderDirectory('en', [localizedDomain]);
    expect(screen.getByRole('link', { name: 'Skyblur EN' })).toBeInTheDocument();
    expect(screen.getByText('Full English spoiler protection details.')).toBeInTheDocument();
    enView.unmount();

    renderDirectory('fr', [localizedDomain]);
    expect(screen.getByText('Full English spoiler protection details.')).toBeInTheDocument();
  });

  it('filters cards by search query including full description and localized text', () => {
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        atstoreFullDescription: 'Bracket-based masking tool',
        atstoreLocalized: {
          ja: {
            fullDescription: '伏せ字でネタバレ防止',
          },
        },
      },
      sampleDomains[1],
    ];
    renderDirectory('en', domains);
    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);

    fireEvent.change(search, { target: { value: 'masking' } });
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();

    fireEvent.change(search, { target: { value: 'ネタバレ' } });
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();
  });

  it('shows the at-store Published by the developer badge only for linked developer-published apps and preserves line breaks & spaces', () => {
    const multilineDesc = 'Line 1  with spaces\n\nLine 2';
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        description: undefined,
        atstoreLinked: true,
        atstorePublishedByDeveloper: true,
        atstoreFullDescription: multilineDesc,
      },
      {
        ...sampleDomains[1],
        atstoreLinked: true,
        atstorePublishedByDeveloper: false,
      },
      {
        ...sampleDomains[2],
        atstoreLinked: false,
        atstorePublishedByDeveloper: true,
      },
    ];
    const { container } = renderDirectory('en', domains);

    const badges = screen.getAllByText(enMessages.Directory.atstore_published_by_developer);
    expect(badges).toHaveLength(1);

    const descEl = Array.from(container.querySelectorAll('p')).find(
      (p) => p.textContent === multilineDesc,
    );
    expect(descEl).toBeTruthy();
  });

  it('splits hierarchical category slugs into clickable tags and supports searching and selecting them', () => {
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        atstoreCategorySlugs: ['apps/bluesky/moderation'],
      },
      {
        ...sampleDomains[1],
        categorySlugs: ['tools/scheduling'],
      },
    ];
    renderDirectory('en', domains);

    expect(screen.queryByText('Apps / Bluesky / Moderation')).toBeNull();
    const blueskyTag = screen.getByRole('button', { name: 'Bluesky' });
    const moderationTag = screen.getByRole('button', { name: 'Moderation' });
    expect(blueskyTag).toHaveAttribute('aria-pressed', 'false');
    expect(moderationTag).toBeInTheDocument();

    // Clicking a tag filters cards and toggles active state
    fireEvent.click(moderationTag);
    expect(moderationTag).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();

    // Clicking again clears the filter
    fireEvent.click(moderationTag);
    expect(moderationTag).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Beta Tool')).toBeInTheDocument();

    // Searching by decomposed category tag works
    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);
    fireEvent.change(search, { target: { value: 'Bluesky' } });
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();
    fireEvent.change(search, { target: { value: '' } });

    // Category Select uses "All categories" placeholder and filters when selecting an option
    const categorySelect = screen.getByRole('textbox', { name: enMessages.Directory.category_filter_label });
    expect(categorySelect).toHaveAttribute('placeholder', enMessages.Directory.category_all);
    fireEvent.click(categorySelect);
    fireEvent.click(screen.getByRole('option', { name: 'Scheduling' }));
    expect(screen.getByText('Beta Tool')).toBeInTheDocument();
    expect(screen.queryByText('Alpha App')).toBeNull();
  });
});
