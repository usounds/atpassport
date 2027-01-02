// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

const facetDomains: VerifiedDomain[] = [
  {
    ...sampleDomains[0],
    domain: 'client.example',
    appName: 'Client App',
    appUrl: 'https://client.example',
    description: 'Social microblog client',
    externalAppInfoCategorySlugs: ['apps/bluesky/client'],
    externalAppInfoAppTags: ['social'],
  },
  {
    ...sampleDomains[0],
    domain: 'moderation.example',
    appName: 'Moderation App',
    appUrl: 'https://moderation.example',
    description: 'Moderation helper',
    externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
    externalAppInfoAppTags: ['social', 'developer'],
  },
  {
    ...sampleDomains[1],
    domain: 'pds.example',
    appName: 'PDS Tool',
    appUrl: 'https://pds.example',
    description: 'Developer PDS utility',
    externalAppInfoCategorySlugs: ['protocol/pds'],
    externalAppInfoAppTags: ['developer'],
  },
];

function renderDirectory(
  locale = 'en',
  domains = sampleDomains,
  detail = false,
  filters: { initialQuery?: string; initialCategories?: string[]; initialTags?: string[] } = {},
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={enMessages}>
      <DirectoryClient
        locale={locale}
        initialDomains={domains}
        detail={detail}
        initialQuery={filters.initialQuery}
        initialCategories={filters.initialCategories}
        initialTags={filters.initialTags}
      />
    </NextIntlClientProvider>,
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
    expect(openLinks[0]).toHaveAttribute('data-variant', 'outline');
    expect(openLinks[0]).toHaveAttribute('data-size', 'default');
    expect(screen.getByTestId('directory-header-action')).toContainElement(openLinks[0]);
    expect(legacyView.container.querySelector('article')).toContainElement(openLinks[0]);
    expect(screen.getByTestId('directory-sticky-action')).toHaveAttribute('aria-hidden', 'true');
    legacyView.unmount();

    renderDirectory('en', [sampleDomains[0]], true);
    const detailLogin = screen.getByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(detailLogin).toHaveTextContent(enMessages.Directory.login_with_passport);
    expect(detailLogin).toHaveAttribute('data-variant', 'default');
    expect(detailLogin).toHaveAttribute('data-size', 'default');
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
    expect(sticky).toHaveAttribute('inert');

    // Header action visible → hidden
    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(sticky).toHaveAttribute('inert');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(1);
    expect(within(sticky).queryByRole('link', { name: enMessages.Directory.login_with_passport })).toBeNull();

    // Header scrolled away → shown
    io.notify(headerAction, false);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(sticky).not.toHaveAttribute('inert');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(2);
    expect(within(sticky).getByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveAttribute(
      'href',
      '/en/authentication?boarding=alpha.example',
    );

    // No footer observer is registered; the floating action never hides at the footer
    expect(io.observed).not.toContain(footer);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');

    // Header action comes back → hidden
    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(sticky).toHaveAttribute('inert');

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
    expect(sticky).not.toHaveAttribute('inert');

    // Leaving the bottom hides it again while the header action is visible.
    scrollY.mockReturnValue(1300);
    fireEvent.scroll(window);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(sticky).toHaveAttribute('inert');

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
    expect(sticky).toHaveAttribute('inert');
    expect(screen.getAllByRole('link', { name: enMessages.Directory.login_with_passport })).toHaveLength(1);

    intersect(false);
    expect(sticky).toHaveAttribute('aria-hidden', 'false');
    expect(sticky).not.toHaveAttribute('inert');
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

  it('omits the passport badge for Open actions and shows it only for direct login with an app icon', () => {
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
    expect(within(sticky).queryByTestId('floating-passport-badge')).toBeNull();
    expect(sticky.querySelectorAll('img')).toHaveLength(1);
    const openStickyLink = within(sticky).getByRole('link', { name: enMessages.Directory.open_app });
    expect(openStickyLink).toHaveAttribute('data-variant', 'outline');
    expect(openStickyLink).toHaveAttribute('href', 'https://legacy.example');
    legacyDetail.unmount();

    const loginDetail = renderDirectory(
      'en',
      [{ ...sampleDomains[0], appInfoSources: ['atstore'], externalAppInfoIconUrl: iconUrl }],
      true,
    );
    io.notify(screen.getByTestId('directory-header-action'), false);
    const loginSticky = screen.getByTestId('directory-sticky-action');
    expect(within(loginSticky).getByTestId('floating-passport-badge')).toBeInTheDocument();
    const loginStickyLink = within(loginSticky).getByRole('link', { name: enMessages.Directory.login_with_passport });
    expect(loginStickyLink).toHaveAttribute('data-variant', 'default');
    loginDetail.unmount();

    const iconlessDetail = renderDirectory('en', [sampleDomains[0]], true);
    io.notify(screen.getByTestId('directory-header-action'), false);
    const iconlessSticky = screen.getByTestId('directory-sticky-action');
    expect(within(iconlessSticky).queryByTestId('floating-passport-badge')).toBeNull();
    expect(iconlessSticky.querySelectorAll('img')).toHaveLength(0);
    iconlessDetail.unmount();
  });

  it('moves focus to the header CTA when the floating action hides while focused and does not steal focus on show', () => {
    const io = stubIntersectionObserver();
    const detailView = renderDirectory('en', [sampleDomains[0]], true);
    const headerAction = screen.getByTestId('directory-header-action');
    const headerLink = within(headerAction).getByRole('link', { name: enMessages.Directory.login_with_passport });
    const sticky = screen.getByTestId('directory-sticky-action');

    io.notify(headerAction, true);
    expect(document.activeElement).not.toBe(sticky.querySelector('a'));
    io.notify(headerAction, false);
    const floatingLink = within(sticky).getByRole('link', { name: enMessages.Directory.login_with_passport });
    floatingLink.focus();
    expect(floatingLink).toHaveFocus();

    io.notify(headerAction, true);
    expect(sticky).toHaveAttribute('aria-hidden', 'true');
    expect(headerLink).toHaveFocus();
    detailView.unmount();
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

  it('renders category paths as clickable tags and filters exact or descendant paths', () => {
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
    const view = renderDirectory('en', domains);

    const moderationTag = screen.getByRole('button', { name: 'Bluesky / Moderation' });
    expect(screen.getByRole('button', { name: 'Tools / Scheduling' })).toBeInTheDocument();
    expect(moderationTag).toHaveAttribute('aria-pressed', 'false');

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
    view.unmount();

    renderDirectory('en', domains, false, { initialCategories: ['apps/bluesky'] });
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
    expect(screen.getByRole('button', { name: 'Bluesky / Moderation' })).toBeInTheDocument();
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

  it('opens the category tree, collapses/expands, searches, and filters descendants from a parent category', async () => {
    const view = renderDirectory('en', facetDomains);
    const trigger = screen.getByRole('button', { name: 'Filter by category' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Category' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const collapse = within(dialog).getByRole('button', { name: 'Collapse Bluesky' });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapse);
    expect(within(dialog).getByRole('button', { name: 'Expand Bluesky' }))
      .toHaveAttribute('aria-expanded', 'false');
    expect(within(dialog).queryByRole('checkbox', { name: 'Client' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Expand Bluesky' }));
    expect(within(dialog).getByRole('button', { name: 'Collapse Bluesky' }))
      .toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByRole('checkbox', { name: 'Client' })).toBeVisible();

    const search = within(dialog).getByRole('textbox', { name: 'Search categories' });
    fireEvent.change(search, { target: { value: 'moder' } });
    expect(within(dialog).getByRole('checkbox', { name: 'Bluesky / Moderation' })).toBeVisible();
    expect(within(dialog).queryByRole('checkbox', { name: 'Client' })).toBeNull();

    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(within(dialog).getByText('No matches')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'Blue' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Bluesky' }));

    expect(screen.getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('PDS Tool')).toBeNull();
    expect(new URL(window.location.href).searchParams.getAll('category')).toEqual(['apps/bluesky']);

    fireEvent.change(search, { target: { value: '' } });
    const coveredChild = within(dialog).getByRole('checkbox', { name: 'Moderation' });
    expect(coveredChild).toBeChecked();
    expect(coveredChild).toBeDisabled();
    expect(coveredChild).toHaveAttribute('title', 'Included by Bluesky');
    expect(within(dialog).getByRole('checkbox', { name: 'Bluesky' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Bluesky' })).not.toBeDisabled();

    view.unmount();
  });

  it('marks an ancestor category as mixed when only a descendant is selected', async () => {
    const view = renderDirectory('en', facetDomains, false, {
      initialCategories: ['apps/bluesky/client'],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Filter by category/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category' });
    const parent = within(dialog).getByRole('checkbox', { name: 'Bluesky' });
    expect(parent).toHaveAttribute('aria-checked', 'mixed');
    expect(within(dialog).getByRole('checkbox', { name: 'Client' })).toBeChecked();

    fireEvent.click(parent);
    expect(within(dialog).getByRole('checkbox', { name: 'Bluesky' })).toBeChecked();
    const coveredChild = within(dialog).getByRole('checkbox', { name: 'Client' });
    expect(coveredChild).toBeChecked();
    expect(coveredChild).toBeDisabled();
    expect(new URL(window.location.href).searchParams.getAll('category')).toEqual(['apps/bluesky']);
    view.unmount();
  });

  it('combines multiple categories and tags with OR and intersects category and tag filters', async () => {
    const view = renderDirectory('en', facetDomains);

    fireEvent.click(screen.getByRole('button', { name: 'Filter by category' }));
    let dialog = await screen.findByRole('dialog', { name: 'Category' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Bluesky' }));
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('PDS Tool')).toBeNull();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'PDS' }));
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.getByText('PDS Tool')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter by tags' }));
    dialog = await screen.findByRole('dialog', { name: 'Tag' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'social' }));
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('PDS Tool')).toBeNull();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'developer' }));
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.getByText('PDS Tool')).toBeInTheDocument();
    view.unmount();
    window.history.replaceState(null, '', '/');

    const andView = renderDirectory('en', facetDomains);
    fireEvent.click(screen.getByRole('button', { name: 'Filter by category' }));
    dialog = await screen.findByRole('dialog', { name: 'Category' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Bluesky' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter by tags' }));
    dialog = await screen.findByRole('dialog', { name: 'Tag' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'developer' }));
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('Client App')).toBeNull();
    expect(screen.queryByText('PDS Tool')).toBeNull();

    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);
    fireEvent.change(search, { target: { value: 'Moderation' } });
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'Client' } });
    expect(screen.getByText(enMessages.Directory.no_matching_domains)).toBeInTheDocument();
    expect(screen.queryByText('Moderation App')).toBeNull();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    andView.unmount();
  });

  it('removes chips individually, clears all selections while keeping q, and clears from the empty state', () => {
    const view = renderDirectory('en', facetDomains, false, {
      initialCategories: ['apps/bluesky'],
      initialTags: ['social'],
      initialQuery: 'App',
    });
    const activeFilters = screen.getByRole('group', { name: 'Active filters' });
    expect(within(activeFilters).getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(within(activeFilters).getByRole('button', { name: 'Remove tag: social' })).toBeInTheDocument();

    fireEvent.click(within(activeFilters).getByRole('button', { name: 'Remove tag: social' }));
    expect(within(activeFilters).queryByRole('button', { name: 'Remove tag: social' })).toBeNull();
    expect(within(activeFilters).getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(screen.getByLabelText(enMessages.Directory.search_placeholder)).toHaveValue('App');
    expect(screen.getByRole('button', { name: 'Filter by tags' })).toHaveFocus();
    let params = new URL(window.location.href).searchParams;
    expect(params.get('q')).toBe('App');
    expect(params.getAll('category')).toEqual(['apps/bluesky']);
    expect(params.getAll('tag')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Clear selections' }));
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull();
    const searchAfterClear = screen.getByLabelText(enMessages.Directory.search_placeholder);
    expect(searchAfterClear).toHaveValue('App');
    expect(searchAfterClear).toHaveFocus();
    params = new URL(window.location.href).searchParams;
    expect(params.get('q')).toBe('App');
    expect(params.getAll('category')).toEqual([]);
    expect(params.getAll('tag')).toEqual([]);
    view.unmount();
    window.history.replaceState(null, '', '/');

    const emptyView = renderDirectory('en', facetDomains, false, {
      initialCategories: ['protocol/pds'],
      initialTags: ['social'],
    });
    expect(screen.getByText(enMessages.Directory.no_matching_domains)).toBeInTheDocument();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(enMessages.Directory.no_matching_domains);
    expect(within(status).queryByRole('button')).toBeNull();
    const clearButtons = screen.getAllByRole('button', { name: 'Clear selections' });
    expect(clearButtons).toHaveLength(2);
    fireEvent.click(clearButtons[1]);
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.getByText('PDS Tool')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull();
    expect(screen.getByLabelText(enMessages.Directory.search_placeholder)).toHaveFocus();
    emptyView.unmount();
  });

  it('normalizes selected tags from the URL and props consistently with app tags', async () => {
    const longTag = 'a'.repeat(51);
    const manyTags = Array.from({ length: 31 }, (_, index) => `tag-${String(index + 1).padStart(2, '0')}`);
    const params = new URLSearchParams();
    for (const tag of [' Social ', 'SOCIAL', ' Social ', longTag, ...manyTags]) {
      params.append('tag', tag);
    }
    window.history.replaceState(null, '', `/?${params.toString()}`);

    const view = renderDirectory('en', facetDomains);
    const activeFilters = screen.getByRole('group', { name: 'Active filters' });
    expect(within(activeFilters).getByRole('button', { name: 'Remove tag: social' })).toBeInTheDocument();
    expect(within(activeFilters).queryByRole('button', { name: 'Remove tag: Social' })).toBeNull();
    expect(within(activeFilters).getAllByRole('button', { name: /^Remove tag:/ })).toHaveLength(30);
    expect(within(activeFilters).getByRole('button', { name: 'Remove tag: tag-29' })).toBeInTheDocument();
    expect(within(activeFilters).queryByRole('button', { name: 'Remove tag: tag-30' })).toBeNull();
    expect(within(activeFilters).queryByRole('button', { name: new RegExp(longTag) })).toBeNull();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('PDS Tool')).toBeNull();

    const moderationCard = screen.getByText('Moderation App').closest('article')!;
    expect(within(moderationCard).getByRole('button', { name: 'social' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(moderationCard).getByRole('button', { name: 'developer' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /^Filter by tags/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Tag' });
    expect(within(dialog).getByRole('checkbox', { name: 'social' })).toBeChecked();
    expect(within(dialog).queryByRole('checkbox', { name: 'Social' })).toBeNull();
    view.unmount();
    window.history.replaceState(null, '', '/');

    const propsView = renderDirectory('en', facetDomains, false, {
      initialTags: [' Social ', 'SOCIAL', longTag, ...manyTags],
    });
    const propFilters = screen.getByRole('group', { name: 'Active filters' });
    expect(within(propFilters).getByRole('button', { name: 'Remove tag: social' })).toBeInTheDocument();
    expect(within(propFilters).getAllByRole('button', { name: /^Remove tag:/ })).toHaveLength(30);
    propsView.unmount();
  });

  it('normalizes ancestor/descendant categories from the URL and keeps unknown valid slugs while dropping invalid ones', () => {
    window.history.replaceState(
      null,
      '',
      '/?category=apps%2Fbluesky&category=apps%2Fbluesky%2Fclient',
    );
    const ancestorView = renderDirectory('en', facetDomains);
    expect(screen.getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove category: Bluesky / Client' })).toBeNull();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    ancestorView.unmount();

    window.history.replaceState(
      null,
      '',
      '/?category=apps%2Fbluesky&category=unknown%2Fpath&category=Invalid%20Slug&category=..%2Fbad',
    );
    const unknownView = renderDirectory('en', facetDomains);
    expect(screen.getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove category: Unknown / Path' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Invalid/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /\.\./ })).toBeNull();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    unknownView.unmount();

    window.history.replaceState(null, '', '/');
    const propsView = renderDirectory('en', facetDomains, false, {
      initialCategories: ['apps/bluesky/client', 'apps/bluesky', 'apps/bluesky/client'],
      initialTags: ['social', 'developer', 'social'],
    });
    expect(screen.getByRole('button', { name: 'Remove category: Bluesky' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove category: Bluesky / Client' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove tag: social' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove tag: developer' })).toBeInTheDocument();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.getByText('Moderation App')).toBeInTheDocument();
    expect(screen.queryByText('PDS Tool')).toBeNull();
    propsView.unmount();
  });

  it('writes repeated sorted category/tag URL params and restores filters on popstate', async () => {
    const view = renderDirectory('en', facetDomains);

    fireEvent.click(screen.getByRole('button', { name: 'Filter by category' }));
    let dialog = await screen.findByRole('dialog', { name: 'Category' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'PDS' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Bluesky' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter by tags' }));
    dialog = await screen.findByRole('dialog', { name: 'Tag' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'social' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'developer' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Tag' })).not.toBeInTheDocument();
    });

    let params = new URL(window.location.href).searchParams;
    expect(params.getAll('category')).toEqual(['apps/bluesky', 'protocol/pds']);
    expect(params.getAll('tag')).toEqual(['developer', 'social']);

    fireEvent.change(screen.getByLabelText(enMessages.Directory.search_placeholder), {
      target: { value: 'Sample' },
    });
    params = new URL(window.location.href).searchParams;
    expect(params.get('q')).toBe('Sample');
    expect(params.getAll('category')).toEqual(['apps/bluesky', 'protocol/pds']);
    expect(params.getAll('tag')).toEqual(['developer', 'social']);

    window.history.replaceState(null, '', '/?q=PDS&category=protocol%2Fpds&tag=developer');
    fireEvent.popState(window);
    expect(screen.getByLabelText(enMessages.Directory.search_placeholder)).toHaveValue('PDS');
    expect(screen.getByRole('button', { name: 'Remove category: Protocol / PDS' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove tag: developer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove category: Bluesky' })).toBeNull();
    expect(screen.getByText('PDS Tool')).toBeInTheDocument();
    expect(screen.queryByText('Client App')).toBeNull();

    window.history.replaceState(null, '', '/?q=Client');
    fireEvent.popState(window);
    expect(screen.getByLabelText(enMessages.Directory.search_placeholder)).toHaveValue('Client');
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull();
    expect(screen.getByText('Client App')).toBeInTheDocument();
    expect(screen.queryByText('Moderation App')).toBeNull();
    view.unmount();
  });

  it('renders secondary category badges and neutral outline tag badges, toggles cards, and keeps details non-interactive', () => {
    const moderationDomain = facetDomains[1];
    const view = renderDirectory('en', [moderationDomain], false, {
      initialCategories: ['apps/bluesky'],
    });
    const card = screen.getByText('Moderation App').closest('article')!;
    const categoryButton = within(card).getByRole('button', { name: 'Bluesky / Moderation' });
    expect(categoryButton).toHaveAttribute('aria-pressed', 'false');
    const categoryBadge = within(categoryButton).getByText('Bluesky / Moderation');
    expect(categoryBadge).toHaveAttribute('data-slot', 'badge');
    expect(categoryBadge).toHaveAttribute('data-variant', 'secondary');
    const tagButton = within(card).getByRole('button', { name: 'social' });
    const tagBadge = within(tagButton).getByText('social');
    expect(tagBadge).toHaveAttribute('data-slot', 'badge');
    expect(tagBadge).toHaveAttribute('data-variant', 'outline');
    const tagDot = tagBadge.querySelector('span[aria-hidden="true"]');
    expect(tagDot).not.toBeNull();
    expect(tagDot).toHaveClass('bg-muted-foreground');

    fireEvent.click(categoryButton);
    const selectedCategoryButton = within(card).getByRole('button', { name: 'Bluesky / Moderation' });
    expect(selectedCategoryButton).toHaveAttribute('aria-pressed', 'true');
    expect(within(selectedCategoryButton).getByText('Bluesky / Moderation')).toHaveAttribute('data-variant', 'info');
    expect(screen.queryByRole('button', { name: 'Remove category: Bluesky' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove category: Bluesky / Moderation' })).toBeInTheDocument();
    expect(new URL(window.location.href).searchParams.getAll('category')).toEqual(['apps/bluesky/moderation']);

    fireEvent.click(tagButton);
    const selectedTagButton = within(card).getByRole('button', { name: 'social' });
    expect(selectedTagButton).toHaveAttribute('aria-pressed', 'true');
    expect(within(selectedTagButton).getByText('social')).toHaveAttribute('data-variant', 'info');
    expect(screen.getByRole('button', { name: 'Remove tag: social' })).toBeInTheDocument();
    fireEvent.click(selectedTagButton);
    expect(within(card).getByRole('button', { name: 'social' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Remove tag: social' })).toBeNull();
    view.unmount();

    renderDirectory('en', [moderationDomain], true, {
      initialCategories: ['apps/bluesky'],
      initialTags: ['social'],
    });
    expect(screen.queryByLabelText(enMessages.Directory.search_placeholder)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Filter by category/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Filter by tags/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull();
    const detailCard = screen.getByRole('heading', { level: 1, name: 'Moderation App' }).closest('article')!;
    const detailCategoryBadge = within(detailCard).getByText('Bluesky / Moderation');
    const detailTagBadge = within(detailCard).getByText('social');
    expect(detailCategoryBadge).toHaveAttribute('data-slot', 'badge');
    expect(detailCategoryBadge).toHaveAttribute('data-variant', 'secondary');
    expect(detailTagBadge).toHaveAttribute('data-slot', 'badge');
    expect(detailTagBadge).toHaveAttribute('data-variant', 'outline');
    const detailTagDot = detailTagBadge.querySelector('span[aria-hidden="true"]');
    expect(detailTagDot).not.toBeNull();
    expect(detailTagDot).toHaveClass('bg-muted-foreground');
    expect(within(detailCard).queryByRole('button', { name: 'Bluesky / Moderation' })).toBeNull();
    expect(within(detailCard).queryByRole('button', { name: 'social' })).toBeNull();
    expect(within(detailCard).getByText('Category')).toBeInTheDocument();
    expect(within(detailCard).getByText('Tag')).toBeInTheDocument();
  });

  it('restores the saved list scroll position only when the current URL matches', () => {
    window.history.replaceState(null, '', '/?q=other');
    sessionStorage.setItem(
      'atpassport.directory.return',
      JSON.stringify({ listUrl: '/?q=Client', scrollY: 320 }),
    );
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    const raf = vi.fn((callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const mismatchView = renderDirectory();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('atpassport.directory.return')).not.toBeNull();
    mismatchView.unmount();

    window.history.replaceState(null, '', '/?q=Client');
    const matchedView = renderDirectory();
    expect(raf).toHaveBeenCalled();
    expect(scrollTo).toHaveBeenCalledWith({ top: 320, behavior: 'instant' });
    expect(sessionStorage.getItem('atpassport.directory.return')).toBeNull();
    matchedView.unmount();
  });

  it('shows a no domains empty state when nothing is published', () => {
    renderDirectory('en', []);
    expect(screen.getByText(enMessages.Directory.no_domains)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filter by category/ })).toBeNull();
  });

  it('falls back to the search input when removing a filter whose trigger is not rendered', () => {
    window.history.replaceState(null, '', '/?category=unknown%2Fpath');
    const view = renderDirectory('en', sampleDomains);
    expect(screen.queryByRole('button', { name: /^Filter by category/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove category: Unknown / Path' }));
    expect(screen.getByLabelText(enMessages.Directory.search_placeholder)).toHaveFocus();
    view.unmount();
  });

  it('shows app information source tooltips on focus and touch and closes them on dismissal', async () => {
    const view = renderDirectory('en', [{ ...sampleDomains[0], appInfoSources: ['manual'] }]);
    const trigger = screen.getByRole('button', {
      name: `App information source: ${enMessages.Directory.app_info_source_manual}`,
    });

    act(() => { trigger.focus(); });
    const focusedTooltip = await screen.findByRole('tooltip');
    expect(focusedTooltip).toHaveTextContent(enMessages.Directory.app_info_source_title);
    expect(focusedTooltip).toHaveTextContent(enMessages.Directory.app_info_source_manual);

    act(() => { screen.getByRole('link', { name: 'Alpha App' }).focus(); });
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    const touchTap = () => {
      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.pointerUp(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
    };

    touchTap();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      enMessages.Directory.app_info_source_manual,
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    touchTap();
    await screen.findByRole('tooltip');
    touchTap();
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    touchTap();
    await screen.findByRole('tooltip');
    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    touchTap();
    await screen.findByRole('tooltip');
    act(() => { screen.getByRole('link', { name: 'did:plc:alpha' }).focus(); });
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });
    view.unmount();
  });

  it('opens screenshot dialog with the pressed image number and returns focus to its opener', async () => {
    const shot1 = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/shot1@jpeg';
    const shot2 = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:alpha/shot2@jpeg';
    const galleryDomain: VerifiedDomain = {
      ...sampleDomains[0],
      domain: 'gallery.example',
      appName: 'Gallery App',
      appInfoSources: ['atstore'],
      externalAppInfoName: 'Gallery App',
      externalAppInfoScreenshotUrls: [shot1, shot2],
    };
    const view = renderDirectory('en', [galleryDomain], true);
    expect(screen.getByRole('button', { name: 'Open screenshot 1' })).toBeInTheDocument();
    const opener = screen.getByRole('button', { name: 'Open screenshot 2' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = await screen.findByRole('dialog', { name: 'Screenshot 2' });
    expect(within(dialog).getByText('Screenshot 2')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: enMessages.Directory.screenshot_close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Screenshot 2' })).not.toBeInTheDocument();
    });
    expect(opener).toHaveFocus();

    fireEvent.click(opener);
    const secondDialog = await screen.findByRole('dialog', { name: 'Screenshot 2' });
    fireEvent.keyDown(secondDialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Screenshot 2' })).not.toBeInTheDocument();
    });
    expect(opener).toHaveFocus();
    view.unmount();
  });

  it('keeps the category popover open on Clear and moves focus to search when Clear becomes disabled', async () => {
    const view = renderDirectory('en', facetDomains, false, {
      initialCategories: ['apps/bluesky'],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Filter by category/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category' });
    const clear = within(dialog).getByRole('button', { name: 'Clear' });
    expect(clear).toBeEnabled();
    fireEvent.click(clear);
    expect(screen.getByRole('dialog', { name: 'Category' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove category: Bluesky' })).toBeNull();
    const search = within(dialog).getByRole('textbox', { name: 'Search categories' });
    await waitFor(() => {
      expect(search).toHaveFocus();
    });
    view.unmount();
  });

  it('closes popovers at the Tab boundaries with default behavior preserved and restores focus', async () => {
    const view = renderDirectory('en', facetDomains);
    const trigger = screen.getByRole('button', { name: 'Filter by category' });
    fireEvent.click(trigger);
    let dialog = await screen.findByRole('dialog', { name: 'Category' });
    const tabbables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
    const lastTabbable = tabbables[tabbables.length - 1];
    lastTabbable.focus();
    const tabNotCanceled = fireEvent.keyDown(lastTabbable, { key: 'Tab' });
    expect(tabNotCanceled).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    dialog = await screen.findByRole('dialog', { name: 'Category' });
    const search = within(dialog).getByRole('textbox', { name: 'Search categories' });
    expect(search).toHaveFocus();
    const shiftTabNotCanceled = fireEvent.keyDown(search, { key: 'Tab', shiftKey: true });
    expect(shiftTabNotCanceled).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    dialog = await screen.findByRole('dialog', { name: 'Category' });
    const activeSearch = within(dialog).getByRole('textbox', { name: 'Search categories' });
    fireEvent.keyDown(activeSearch, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
    view.unmount();
  });

  it('retains focus on an outside click target, restores the trigger on whitespace, and keeps another trigger search focused', async () => {
    const view = renderDirectory('en', facetDomains);
    const categoryTrigger = screen.getByRole('button', { name: 'Filter by category' });
    const tagTrigger = screen.getByRole('button', { name: 'Filter by tags' });
    const settle = () => act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    fireEvent.click(categoryTrigger);
    await screen.findByRole('dialog', { name: 'Category' });
    await settle();
    const outside = document.createElement('button');
    outside.type = 'button';
    outside.textContent = 'Outside action';
    document.body.appendChild(outside);
    outside.focus();
    fireEvent.pointerDown(outside);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    expect(outside).toHaveFocus();
    outside.remove();

    fireEvent.click(categoryTrigger);
    await screen.findByRole('dialog', { name: 'Category' });
    await settle();
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    expect(categoryTrigger).toHaveFocus();

    fireEvent.pointerDown(categoryTrigger);
    fireEvent.click(categoryTrigger);
    await screen.findByRole('dialog', { name: 'Category' });
    await settle();
    fireEvent.pointerDown(tagTrigger);
    fireEvent.click(tagTrigger);
    const tagDialog = await screen.findByRole('dialog', { name: 'Tag' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(within(tagDialog).getByRole('textbox', { name: 'Search tags' })).toHaveFocus();
    });
    view.unmount();
  });
});
