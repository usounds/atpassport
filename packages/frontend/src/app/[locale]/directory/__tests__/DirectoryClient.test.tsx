// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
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

function renderDirectory(locale = 'en', domains = sampleDomains, detail = false) {
  return render(
    <MantineProvider>
      <NextIntlClientProvider locale={locale} messages={enMessages}>
        <DirectoryClient locale={locale} initialDomains={domains} detail={detail} />
      </NextIntlClientProvider>
    </MantineProvider>,
  );
}

interface FakeObserver {
  callback: IntersectionObserverCallback;
  disconnected: boolean;
}

function stubIntersectionObserver() {
  const observers: FakeObserver[] = [];
  const observed: Element[] = [];
  vi.stubGlobal('IntersectionObserver', class {
    private record: FakeObserver;
    constructor(callback: IntersectionObserverCallback) {
      this.record = { callback, disconnected: false };
      observers.push(this.record);
    }
    observe(target: Element) { observed.push(target); }
    unobserve() { /* not used by the component */ }
    disconnect() { this.record.disconnected = true; }
  });
  const notify = (target: Element, isIntersecting: boolean) => {
    for (const observer of observers) {
      if (observer.disconnected) continue;
      act(() => {
        observer.callback(
          [{ isIntersecting, target } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
    }
  };
  const disconnectCount = () => observers.filter((observer) => observer.disconnected).length;
  return { observed, notify, disconnectCount };
}

function appendSiteFooter(): HTMLElement {
  const footer = document.createElement('footer');
  document.body.appendChild(footer);
  return footer;
}

describe('DirectoryClient', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('links supported apps to /authentication?boarding= and hides the Open button in list view for legacy domains', () => {
    const view = renderDirectory();

    expect(screen.getByRole('link', { name: 'Alpha App' })).toHaveAttribute('href', 'https://alpha.example/home');
    expect(screen.getByRole('link', { name: 'Beta Tool' })).toHaveAttribute('href', 'https://beta.example');
    expect(screen.getByRole('link', { name: 'legacy.example' })).toHaveAttribute('href', 'https://legacy.example');
    expect(screen.getByText('alpha.example')).toBeInTheDocument();
    expect(screen.getAllByText('legacy.example')).toHaveLength(1);

    const loginLinks = screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(loginLinks).toHaveLength(2);
    expect(loginLinks[0]).toHaveAttribute('href', '/en/authentication?boarding=alpha.example');
    expect(loginLinks[0]).toHaveTextContent(enMessages.Directory.login_short);
    expect(loginLinks[1]).toHaveAttribute('href', '/en/authentication?boarding=beta.example');
    expect(loginLinks[1]).toHaveTextContent(enMessages.Directory.login_short);

    expect(screen.queryByRole('link', { name: enMessages.Directory.open_app })).toBeNull();

    expect(screen.queryByText(enMessages.Directory.verified_by)).toBeNull();
    expect(screen.getByRole('link', { name: 'did:plc:alpha' })).toHaveAttribute(
      'title',
      `${enMessages.Directory.verified_by}: did:plc:alpha`,
    );
    view.unmount();

    const legacyView = renderDirectory('en', [sampleDomains[2]], true);
    const openLinks = screen.getAllByRole('link', { name: enMessages.Directory.open_app });
    expect(openLinks).toHaveLength(1);
    expect(openLinks[0]).toHaveAttribute('href', 'https://legacy.example');
    expect(openLinks[0]).toHaveTextContent(enMessages.Directory.open_short);
    expect(openLinks[0]).toHaveAttribute('data-variant', 'default');
    expect(openLinks[0]).toHaveAttribute('data-size', 'md');
    expect(screen.getByTestId('directory-header-action')).toContainElement(openLinks[0]);
    expect(legacyView.container.querySelector('article')).toContainElement(openLinks[0]);
    expect(screen.getByTestId('directory-sticky-action')).toHaveAttribute('aria-hidden', 'true');
    legacyView.unmount();

    renderDirectory('en', [sampleDomains[0]], true);
    const detailLogin = screen.getByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(detailLogin).toHaveTextContent(enMessages.Directory.login_with_passport);
    expect(detailLogin).toHaveAttribute('data-variant', 'filled');
    expect(detailLogin).toHaveAttribute('data-size', 'md');
    expect(screen.getByTestId('directory-header-action')).toContainElement(detailLogin);
  });

  it('shows the floating detail action once the header action scrolls away and keeps it visible at the footer', () => {
    const io = stubIntersectionObserver();
    const footer = appendSiteFooter();

    const detailView = renderDirectory('en', [sampleDomains[0]], true);
    const headerAction = screen.getByTestId('directory-header-action');
    const sticky = screen.getByTestId('directory-sticky-action');
    expect(io.observed).toEqual([headerAction]);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');

    // Header action visible → hidden
    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(1);

    // Header scrolled away → shown
    io.notify(headerAction, false);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(sticky).toHaveClass(/stickyActionBarVisible/);
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(2);

    // No footer observer is registered; the floating action never hides at the footer
    expect(io.observed).not.toContain(footer);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');

    // Header action comes back → hidden
    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(sticky).not.toHaveClass(/stickyActionBarVisible/);

    detailView.unmount();
    footer.remove();
    expect(io.disconnectCount()).toBe(1);
  });

  it('shows the floating detail action at the page end even when the header action remains visible', () => {
    const io = stubIntersectionObserver();
    const scrollHeight = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2400);
    const innerHeight = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1000);
    const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);

    const detailView = renderDirectory('en', [sampleDomains[0]], true);
    const headerAction = screen.getByTestId('directory-header-action');
    const sticky = screen.getByTestId('directory-sticky-action');

    // Header action is still on screen near the top.
    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');

    // Reaching the bottom keeps the bar visible even though the header action
    // has not scrolled out of a tall viewport.
    scrollY.mockReturnValue(1400);
    fireEvent.scroll(window);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(sticky).toHaveClass(/stickyActionBarVisible/);

    // Leaving the bottom hides it again while the header action is visible.
    scrollY.mockReturnValue(1300);
    fireEvent.scroll(window);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');

    detailView.unmount();
    scrollHeight.mockRestore();
    innerHeight.mockRestore();
    scrollY.mockRestore();
  });

  it('never renders the floating bar in list view', () => {
    const io = stubIntersectionObserver();

    const detailView = renderDirectory('en', [sampleDomains[0]], true);
    const headerAction = screen.getByTestId('directory-header-action');
    const sticky = screen.getByTestId('directory-sticky-action');
    expect(io.observed).toEqual([headerAction]);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');

    const intersect = (isIntersecting: boolean) => io.notify(headerAction, isIntersecting);
    intersect(true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(1);

    intersect(false);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(2);

    detailView.unmount();
    expect(io.disconnectCount()).toBe(1);

    renderDirectory();
    expect(screen.queryByTestId('directory-sticky-action')).toBeNull();
    expect(io.observed).toEqual([headerAction]);
  });

  it('keeps only the decorative icon avatar and the action inside the floating detail action bar', () => {
    const io = stubIntersectionObserver();

    const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:alpha/icon@jpeg';
    const detailView = renderDirectory(
      'en',
      [{ ...sampleDomains[0], appInfoSources: ['atstore'], externalAppInfoIconUrl: iconUrl }],
      true,
    );
    const headerAction = screen.getByTestId('directory-header-action');
    io.notify(headerAction, false);
    const sticky = screen.getByTestId('directory-sticky-action');
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    const avatars = sticky.querySelectorAll('img');
    expect(avatars).toHaveLength(1);
    expect(avatars[0]).toHaveAttribute('src', iconUrl);
    expect(avatars[0]).toHaveAttribute('alt', '');
    // No app name in the floating bar; the header keeps it.
    expect(within(sticky).queryByText('Alpha App')).toBeNull();
    expect(within(sticky).getByRole('link', { name: enMessages.Directory.login_with_passport })).toBeInTheDocument();
    detailView.unmount();
  });

  it('omits the passport badge and marks the floating bar as default-variant when the app has no boarding URL', () => {
    const io = stubIntersectionObserver();
    const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:legacy/icon@jpeg';

    const legacyDetail = renderDirectory(
      'en',
      [{ ...sampleDomains[2], appInfoSources: ['atstore'], externalAppInfoIconUrl: iconUrl }],
      true,
    );
    io.notify(screen.getByTestId('directory-header-action'), false);
    const sticky = screen.getByTestId('directory-sticky-action');
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(sticky).toHaveClass(/stickyActionBarDefault/);
    expect(sticky.querySelector('[class*="stickyPassportBadge"]')).toBeNull();
    expect(sticky.querySelectorAll('img')).toHaveLength(1);
    expect(within(sticky).getByRole('link', { name: enMessages.Directory.open_app })).toBeInTheDocument();
    legacyDetail.unmount();

    const loginDetail = renderDirectory(
      'en',
      [{ ...sampleDomains[0], appInfoSources: ['atstore'], externalAppInfoIconUrl: iconUrl }],
      true,
    );
    io.notify(screen.getByTestId('directory-header-action'), false);
    const loginSticky = screen.getByTestId('directory-sticky-action');
    expect(loginSticky).not.toHaveClass(/stickyActionBarDefault/);
    expect(loginSticky.querySelector('[class*="stickyPassportBadge"]')).not.toBeNull();
    expect(within(loginSticky).getByRole('link', { name: enMessages.Directory.login_with_passport })).toBeInTheDocument();
    loginDetail.unmount();
  });

  it('hides legal links on list cards and shows only valid HTTPS links above the detail attribution section', () => {
    const listView = renderDirectory();
    expect(screen.queryByRole('link', { name: enMessages.Directory.terms_of_service })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: enMessages.Directory.privacy_policy })).not.toBeInTheDocument();
    listView.unmount();

    const detailView = renderDirectory('en', [sampleDomains[0]], true);
    const sourceRegion = screen.getByRole('region', { name: enMessages.Directory.app_info_source_title });
    const ownerLink = screen.getByRole('link', { name: 'did:plc:alpha' });
    const termsLink = screen.getByRole('link', { name: enMessages.Directory.terms_of_service });
    const privacyLink = screen.getByRole('link', { name: enMessages.Directory.privacy_policy });
    expect(within(sourceRegion).queryByRole('link', { name: enMessages.Directory.terms_of_service })).not.toBeInTheDocument();
    expect(within(sourceRegion).queryByRole('link', { name: enMessages.Directory.privacy_policy })).not.toBeInTheDocument();
    expect(termsLink).toHaveAttribute('href', 'https://alpha.example/terms');
    expect(termsLink).toHaveAttribute('target', '_blank');
    expect(termsLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(privacyLink).toHaveAttribute('href', 'https://alpha.example/privacy');
    expect(privacyLink).toHaveAttribute('target', '_blank');
    expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(ownerLink.compareDocumentPosition(termsLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(termsLink.compareDocumentPosition(sourceRegion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    detailView.unmount();

    const unsafeView = renderDirectory('en', [sampleDomains[1]], true);
    expect(screen.queryByRole('link', { name: enMessages.Directory.terms_of_service })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: enMessages.Directory.privacy_policy })).not.toBeInTheDocument();
    unsafeView.unmount();

    const noLinksView = renderDirectory('en', [sampleDomains[2]], true);
    const noLinksRegion = screen.getByRole('region', { name: enMessages.Directory.app_info_source_title });
    expect(within(noLinksRegion).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: enMessages.Directory.terms_of_service })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: enMessages.Directory.privacy_policy })).not.toBeInTheDocument();
    noLinksView.unmount();
  });

  it('renders cdn.bsky.app app icons and ignores unsafe icon hosts', () => {
    const validIcon = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:alpha/icon@jpeg';
    const domains: VerifiedDomain[] = [
      { ...sampleDomains[0], appInfoSources: ['atstore'], externalAppInfoIconUrl: validIcon },
      { ...sampleDomains[1], appInfoSources: ['atstore'], externalAppInfoIconUrl: 'https://evil.example/icon.png' },
    ];
    const { container } = renderDirectory('en', domains);
    const images = Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(images).toContain(validIcon);
    expect(images).not.toContain('https://evil.example/icon.png');
  });

  it('shows short descriptions until expanded and uses localized detail and safe at-store cover images', () => {
    const localizedDomain: VerifiedDomain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore', 'tokimeki'],
      externalAppInfoHeroImageUrl: 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/cover@jpeg',
      description: 'Manual fallback',
      externalAppInfoDescription: '伏せ字ツール',
      externalAppInfoFullDescription: 'SkyblurはBlueskyの投稿を伏せ字にできるツールです。',
      externalAppInfoLocalized: {
        en: {
          name: 'Skyblur EN',
          description: 'Spoiler tool',
          fullDescription: 'Full English spoiler protection details.',
        },
      },
    };
    const manualDomain: VerifiedDomain = {
      ...sampleDomains[1],
      appInfoSources: ['manual'],
      description: 'Custom manual summary',
      externalAppInfoDescription: 'Old catalog summary',
      externalAppInfoFullDescription: 'Should not override manual description.',
    };

    const jaView = renderDirectory('ja', [localizedDomain, manualDomain]);
    expect(screen.getByText('伏せ字ツール')).toBeInTheDocument();
    expect(screen.queryByText('SkyblurはBlueskyの投稿を伏せ字にできるツールです。')).not.toBeInTheDocument();
    expect(jaView.container.querySelector('img[src*="cover%40jpeg"]')).toBeNull();
    expect(screen.getByRole('link', { name: enMessages.Directory.description_expand })).toHaveAttribute('href', '/ja/directory/alpha.example');
    expect(screen.getByText('Custom manual summary')).toBeInTheDocument();
    expect(screen.queryByText('Should not override manual description.')).toBeNull();
    jaView.unmount();

    const detailView = renderDirectory('ja', [localizedDomain], true);
    expect(screen.getByText('SkyblurはBlueskyの投稿を伏せ字にできるツールです。')).toBeInTheDocument();
    expect(detailView.container.querySelector('img[src*="cover%40jpeg"]')).toBeInTheDocument();
    expect(screen.queryByText('Custom manual summary')).not.toBeInTheDocument();
    detailView.unmount();

    const enView = renderDirectory('en', [localizedDomain], true);
    expect(screen.getByRole('link', { name: 'Skyblur EN' })).toBeInTheDocument();
    expect(screen.getByText('Spoiler tool')).toBeInTheDocument();
    expect(screen.getByText('Full English spoiler protection details.')).toBeInTheDocument();
    enView.unmount();

    renderDirectory('fr', [localizedDomain], true);
    expect(screen.getByText('Spoiler tool')).toBeInTheDocument();
    expect(screen.getByText('Full English spoiler protection details.')).toBeInTheDocument();
  });

  it('uses the TOKIMEKI tagline as the default description even when a localized entry only has full details', () => {
    const tagline = 'Blueskyへ伏せ字を使った文章をポストできます。';
    const fullDescription = 'SkyblurはBlueskyへの投稿を伏せ字にして、全文や補足をSkyblur側で表示します。';
    const domain: VerifiedDomain = {
      ...sampleDomains[0],
      domain: 'skyblur.uk',
      appInfoSources: ['tokimeki'],
      externalAppInfoName: 'Skyblur',
      externalAppInfoDescription: tagline,
      externalAppInfoFullDescription: fullDescription,
      externalAppInfoLocalized: { ja: { fullDescription }, en: { description: 'A content warning and spoilers protection tool for Bluesky.' } },
    };
    const list = renderDirectory('ja', [domain]);
    expect(screen.getByText(tagline)).toBeVisible();
    expect(screen.queryByText(fullDescription)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: enMessages.Directory.description_expand })).toHaveAttribute('href', '/ja/directory/skyblur.uk');
    list.unmount();
    renderDirectory('ja', [domain], true);
    expect(screen.getByText(fullDescription)).toBeVisible();
    expect(screen.getByText(tagline)).toBeVisible();
  });

  it('renders a long detailed description as separate paragraphs', () => {
    const first = 'SkyblurはBlueskyへの投稿を伏せ字にします。';
    const second = '公開範囲を選べます。';
    renderDirectory('ja', [{
      ...sampleDomains[0], appInfoSources: ['tokimeki'],
      externalAppInfoDescription: '短い紹介文', externalAppInfoFullDescription: `${first}\n\n${second}`,
    }], true);
    expect(screen.getByText(first).tagName).toBe('P');
    expect(screen.getByText(second).tagName).toBe('P');
    expect(screen.getByText(first)).not.toBe(screen.getByText(second));
  });

  it('filters cards by search query including full description and localized text', () => {
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        appInfoSources: ['tokimeki'],
        externalAppInfoFullDescription: 'Bracket-based masking tool',
        externalAppInfoLocalized: {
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

  it('labels the actual app information sources and preserves line breaks & spaces', () => {
    const multilineDesc = 'Line 1  with spaces\n\nLine 2';
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        description: multilineDesc,
        appInfoSources: ['manual'],
        atstorePublishedByDeveloper: false,
        tokimekiVerifiedByDeveloper: true,
        externalAppInfoFullDescription: 'External cached description that must stay hidden when manual',
      },
      {
        ...sampleDomains[1],
        appInfoSources: ['atstore'],
        atstorePublishedByDeveloper: false,
        tokimekiVerifiedByDeveloper: true,
      },
      {
        ...sampleDomains[2],
        appInfoSources: ['atstore', 'tokimeki'],
        atstorePublishedByDeveloper: false,
        tokimekiVerifiedByDeveloper: false,
      },
    ];
    const { container } = renderDirectory('en', domains);

    const sourceButtons = screen.getAllByRole('button', { name: /App information source/i });
    expect(sourceButtons).toHaveLength(3);
    expect(sourceButtons[0]).toHaveAttribute('aria-label', 'App information source: Information registered by the developer on atpassport');
    expect(sourceButtons[1]).toHaveAttribute('aria-label', 'App information source: at-store');
    expect(sourceButtons[2]).toHaveAttribute('aria-label', 'App information source: at-store, TOKIMEKI Apps');

    const descEl = Array.from(container.querySelectorAll('p')).find(
      (p) => p.textContent === multilineDesc,
    );
    expect(descEl).toBeTruthy();
  });

  it('splits hierarchical category slugs into clickable tags and supports searching by them', () => {
    const domains: VerifiedDomain[] = [
      {
        ...sampleDomains[0],
        externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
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

    fireEvent.click(moderationTag);
    expect(moderationTag).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();

    fireEvent.click(moderationTag);
    expect(moderationTag).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Beta Tool')).toBeInTheDocument();

    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);
    fireEvent.change(search, { target: { value: 'Bluesky' } });
    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();
  });

  it('unconditionally displays AT Store info on directory list and detail when atstorePublishedByDeveloper is true even if appInfoSources is manual', () => {
    const cover = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/approved-cover@jpeg';
    const approvedDomain: VerifiedDomain = {
      ...sampleDomains[0],
      appInfoSources: ['manual'],
      atstorePublishedByDeveloper: true,
      appName: 'Manual Name',
      description: 'Manual Description',
      categorySlugs: ['tools'],
      externalAppInfoName: 'AT Store Name',
      externalAppInfoDescription: 'AT Store Short',
      externalAppInfoFullDescription: 'AT Store Full Detail',
      externalAppInfoHeroImageUrl: cover,
      externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
    };

    const listView = renderDirectory('ja', [approvedDomain]);
    expect(screen.getByRole('link', { name: 'AT Store Name' })).toBeInTheDocument();
    expect(screen.getByText('AT Store Short')).toBeInTheDocument();
    expect(screen.queryByText('Manual Description')).toBeNull();
    expect(screen.getByRole('button', { name: 'Moderation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'App information source: at-store' })).toBeInTheDocument();
    listView.unmount();

    const detailView = renderDirectory('ja', [approvedDomain], true);
    expect(screen.getByRole('heading', { level: 1, name: 'AT Store Name' })).toBeInTheDocument();
    expect(screen.getByText('AT Store Full Detail')).toBeInTheDocument();
    expect(detailView.container.querySelector('img[src*="approved-cover%40jpeg"]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /App information source/i })).toBeNull();
    const attribution = screen.getByRole('region', { name: enMessages.Directory.app_info_source_title });
    expect(attribution).toHaveTextContent(enMessages.Directory.source_field_name);
    expect(attribution).toHaveTextContent(enMessages.Directory.source_field_hero_image);
    expect(attribution).toHaveTextContent('at-store');
  });

  it('groups per-field attribution by source at the bottom of detail pages and hides the header info icon', () => {
    const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:alpha/icon@jpeg';
    const coverUrl = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/cover@jpeg';
    const shotUrl = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/shot1@jpeg';
    const mixedDomain: VerifiedDomain = {
      ...sampleDomains[0],
      domain: 'skyblur.uk',
      appInfoSources: ['atstore', 'tokimeki'],
      externalAppInfoName: 'Skyblur',
      externalAppInfoIconUrl: iconUrl,
      externalAppInfoDescription: '短い説明',
      externalAppInfoFullDescription: '長い説明',
      externalAppInfoHeroImageUrl: coverUrl,
      externalAppInfoScreenshotUrls: [shotUrl],
      externalAppInfoFieldSources: {
        name: 'tokimeki',
        iconUrl: 'tokimeki',
        description: 'tokimeki',
        fullDescription: 'tokimeki',
        heroImageUrl: 'atstore',
        screenshotUrls: 'atstore',
      },
    };

    const view = renderDirectory('ja', [mixedDomain], true);
    expect(screen.queryByRole('button', { name: /App information source/i })).toBeNull();
    const region = screen.getByRole('region', { name: enMessages.Directory.app_info_source_title });
    expect(region.querySelectorAll('dt')).toHaveLength(2);
    expect(region.querySelectorAll('dd')).toHaveLength(2);
    const terms = Array.from(region.querySelectorAll('dt')).map((el) => el.textContent);
    const values = Array.from(region.querySelectorAll('dd')).map((el) => el.textContent);
    expect(terms).toEqual([
      'TOKIMEKI Apps',
      'at-store',
    ]);
    expect(values).toEqual([
      [
        enMessages.Directory.source_field_name_and_icon,
        enMessages.Directory.source_field_short_description,
        enMessages.Directory.source_field_long_description,
      ].join(' · '),
      [
        enMessages.Directory.source_field_hero_image,
        enMessages.Directory.source_field_screenshots,
      ].join(' · '),
    ]);
    view.unmount();

    // Name and icon from different sources are grouped under each source
    renderDirectory('ja', [{
      ...mixedDomain,
      externalAppInfoFieldSources: {
        ...mixedDomain.externalAppInfoFieldSources,
        name: 'atstore',
        iconUrl: 'tokimeki',
      },
    }], true);
    const splitRegion = screen.getByRole('region', { name: enMessages.Directory.app_info_source_title });
    const splitTerms = Array.from(splitRegion.querySelectorAll('dt')).map((el) => el.textContent);
    const splitValues = Array.from(splitRegion.querySelectorAll('dd')).map((el) => el.textContent);
    expect(splitTerms).toEqual([
      'at-store',
      'TOKIMEKI Apps',
    ]);
    expect(splitValues).toEqual([
      [
        enMessages.Directory.source_field_name,
        enMessages.Directory.source_field_hero_image,
        enMessages.Directory.source_field_screenshots,
      ].join(' · '),
      [
        enMessages.Directory.source_field_icon,
        enMessages.Directory.source_field_short_description,
        enMessages.Directory.source_field_long_description,
      ].join(' · '),
    ]);
  });
});
