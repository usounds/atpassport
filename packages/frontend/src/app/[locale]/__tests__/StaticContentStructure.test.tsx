// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@/test/utils';
import AboutPage, { generateStaticParams as aboutStaticParams } from '../about/page';
import TermsPage, { generateStaticParams as termsStaticParams } from '../terms/page';
import PrivacyPage, { generateStaticParams as privacyStaticParams } from '../privacy/page';
import DeveloperGuidePage, {
  generateStaticParams as guideStaticParams,
} from '../developers/guide/page';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('next/script', () => ({
  default: () => null,
}));

vi.mock('@/components/BlueskyEmbedManager', () => ({
  BlueskyEmbedManager: () => null,
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

const GUIDE_TOC_CASES = [
  {
    locale: 'ja',
    tocTitle: '目次',
    noteHeadingId: 'developers-guide-note-title',
    noteHeadingText: 'ドメイン確認まで含めて実装できます',
    h4SampleText: 'Reactログインボタン',
    groups: [
      {
        id: '1-パターン1-アプリatpassport',
        children: ['1-1-sdkを使う場合atpassportclient', '1-2-sdkを使わない場合'],
      },
      {
        id: '2-パターン2-双方向ログイン',
        children: [
          '2-1-共通の注意事項',
          '2-2-sdkを使う場合',
          '2-3-sdkを使わない場合',
          '2-4-開発者ポータル設定',
        ],
      },
      { id: '3-拡張機能による入力アシスト', children: [] },
      {
        id: 'よくある質問',
        children: [
          'atpassportはatprotoアプリに何を追加しますか',
          'atpassportclientライブラリは必須ですか',
          'アプリのホスト確認',
          'なぜドメイン確認が必要ですか',
        ],
      },
    ],
    bodyFragments: [
      '#2-2-sdkを使う場合',
      '#2-3-sdkを使わない場合',
      '#2-4-開発者ポータル設定',
      '#1-2-sdkを使わない場合',
    ],
  },
  {
    locale: 'en',
    tocTitle: 'On this page',
    noteHeadingId: 'developers-guide-note-title',
    noteHeadingText: 'Add domain verification to the integration',
    h4SampleText: 'React login button',
    groups: [
      {
        id: '1-pattern-1-app-to-atpassport',
        children: ['1-1-with-the-sdk-atpassportclient', '1-2-without-the-sdk'],
      },
      {
        id: '2-pattern-2-bidirectional-login',
        children: [
          '2-1-common-notes',
          '2-2-with-the-sdk',
          '2-3-without-the-sdk',
          '2-4-developer-portal-settings',
        ],
      },
      { id: '3-extension-input-assist', children: [] },
      {
        id: 'frequently-asked-questions',
        children: [
          'what-does-atpassport-add-to-an-atproto-app',
          'do-i-need-the-atpassportclient-library',
          'why-should-i-verify-my-domain',
          'app-host-verification',
        ],
      },
    ],
    bodyFragments: [
      '#2-2-with-the-sdk',
      '#2-3-without-the-sdk',
      '#2-4-developer-portal-settings',
      '#1-2-without-the-sdk',
    ],
  },
] as const;

const ABOUT_TOC_CASES = [
  {
    locale: 'ja',
    tocTitle: '目次',
    groups: [
      { id: '2つの連携利用方法', text: '2つの連携・利用方法', children: [] },
      {
        id: '使い方',
        text: '使い方',
        children: [
          { id: 'ハンドルの登録', text: 'ハンドルの登録' },
          { id: 'エクスプレスパス', text: 'エクスプレスパス' },
          { id: 'デバイス間で共有', text: 'デバイス間で共有' },
          { id: 'ブラウザ拡張機能の導入', text: 'ブラウザ拡張機能の導入' },
          { id: 'メタデータ更新', text: 'メタデータ更新' },
        ],
      },
      { id: '開発者の方へ', text: '開発者の方へ', children: [] },
      { id: 'よくある質問-faq', text: 'よくある質問 (FAQ)', children: [] },
    ],
  },
  {
    locale: 'en',
    tocTitle: 'On this page',
    groups: [
      { id: 'two-ways-to-use-atpassport', text: 'Two Ways to Use atpassport', children: [] },
      {
        id: 'how-to-use',
        text: 'How to Use',
        children: [
          { id: 'registering-a-handle', text: 'Registering a Handle' },
          { id: 'express-pass', text: 'Express Pass' },
          { id: 'share-with-other-devices', text: 'Share with Other Devices' },
          { id: 'installing-the-browser-extension', text: 'Installing the Browser Extension' },
          { id: 'updating-metadata', text: 'Updating Metadata' },
        ],
      },
      { id: 'for-developers', text: 'For Developers', children: [] },
      {
        id: 'frequently-asked-questions-faq',
        text: 'Frequently Asked Questions (FAQ)',
        children: [],
      },
    ],
  },
] as const;

describe('Static content structure (real markdown content)', () => {
  it('generates en and ja static params for every static content page', async () => {
    const expected = [{ locale: 'en' }, { locale: 'ja' }];

    await expect(aboutStaticParams()).resolves.toEqual(expected);
    await expect(termsStaticParams()).resolves.toEqual(expected);
    await expect(privacyStaticParams()).resolves.toEqual(expected);
    expect(guideStaticParams()).toEqual(expected);
  });

  it('renders about headings for ja and en', async () => {
    const cases = [
      {
        locale: 'ja',
        title: 'atpassport について',
        h2Texts: ['2つの連携・利用方法', '使い方', '開発者の方へ', 'よくある質問 (FAQ)'],
        useSection: '使い方',
        subSections: [
          'ハンドルの登録',
          'エクスプレスパス',
          'デバイス間で共有',
          'ブラウザ拡張機能の導入',
          'メタデータ更新',
        ],
        faqQuestion: 'Q: 無料で利用できますか？',
      },
      {
        locale: 'en',
        title: 'About atpassport',
        h2Texts: ['Two Ways to Use atpassport', 'How to Use', 'For Developers', 'Frequently Asked Questions (FAQ)'],
        useSection: 'How to Use',
        subSections: [
          'Registering a Handle',
          'Express Pass',
          'Share with Other Devices',
          'Installing the Browser Extension',
          'Updating Metadata',
        ],
        faqQuestion: 'Q: Is it free to use?',
      },
    ] as const;

    for (const testCase of cases) {
      const ui = await AboutPage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      const h1s = container.querySelectorAll('h1');
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toHaveTextContent(testCase.title);

      const h2s = Array.from(container.querySelectorAll('h2'));
      expect(h2s.map((heading) => heading.textContent)).toEqual(testCase.h2Texts);

      const h3s = container.querySelectorAll('h3');
      expect(h3s).toHaveLength(15);
      expect(container.querySelectorAll('h4')).toHaveLength(0);

      expect(
        screen.getByRole('heading', { name: testCase.useSection, level: 2 })
      ).toBeInTheDocument();
      for (const subSection of testCase.subSections) {
        expect(
          screen.getByRole('heading', { name: subSection, level: 3 })
        ).toBeInTheDocument();
      }
      expect(
        screen.getByRole('heading', { name: testCase.faqQuestion, level: 3 })
      ).toBeInTheDocument();

      unmount();
    }
  });

  it('renders developers guide headings preserving markdown heading levels for ja and en', async () => {
    const cases = [
      {
        locale: 'ja',
        title: 'atpassportをatprotoアプリに実装する',
        noteHeading: 'ドメイン確認まで含めて実装できます',
        h2Texts: [
          'ドメイン確認まで含めて実装できます',
          '1. パターン1: アプリ→atpassport',
          '2. パターン2: 双方向ログイン',
          '3. 拡張機能による入力アシスト',
          'よくある質問',
        ],
        h3Sample: '1-1. SDKを使う場合（@atpassport/client）',
        h4Sample: 'Reactログインボタン',
      },
      {
        locale: 'en',
        title: 'Implement atpassport in an atproto app',
        noteHeading: 'Add domain verification to the integration',
        h2Texts: [
          'Add domain verification to the integration',
          '1. Pattern 1: App to atpassport',
          '2. Pattern 2: Bidirectional login',
          '3. Extension Input Assist',
          'Frequently asked questions',
        ],
        h3Sample: '1-1. With the SDK (@atpassport/client)',
        h4Sample: 'React login button',
      },
    ] as const;

    for (const testCase of cases) {
      const ui = await DeveloperGuidePage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      const h1s = container.querySelectorAll('h1');
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toHaveTextContent(testCase.title);

      const h2s = Array.from(container.querySelectorAll('h2'));
      expect(h2s).toHaveLength(5);
      expect(h2s.map((heading) => heading.textContent)).toEqual(testCase.h2Texts);

      const h3s = container.querySelectorAll('h3');
      expect(h3s).toHaveLength(10);

      const h4s = container.querySelectorAll('h4');
      expect(h4s).toHaveLength(13);

      expect(
        screen.getByRole('heading', { name: testCase.noteHeading, level: 2 })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: testCase.h3Sample, level: 3 })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: testCase.h4Sample, level: 4 })
      ).toBeInTheDocument();

      unmount();
    }
  });

  it('renders a guide table of contents wired to headings and two-pane layout for ja and en', async () => {
    for (const testCase of GUIDE_TOC_CASES) {
      const ui = await DeveloperGuidePage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      // Existing heading level counts are unchanged.
      expect(container.querySelectorAll('h1')).toHaveLength(1);
      expect(container.querySelectorAll('h2')).toHaveLength(5);
      expect(container.querySelectorAll('h3')).toHaveLength(10);
      expect(container.querySelectorAll('h4')).toHaveLength(13);

      // The TOC is a nav landmark named by its visible title, and contains no headings itself.
      const nav = screen.getByRole('navigation', { name: testCase.tocTitle });
      expect(nav.tagName).toBe('NAV');
      const labelledBy = nav.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      expect(document.getElementById(labelledBy ?? '')).toHaveTextContent(testCase.tocTitle);
      expect(within(nav).queryAllByRole('heading')).toHaveLength(0);

      // The guide note H2 (outside markdown) and H4 headings are not part of the TOC.
      expect(nav.querySelector(`#${testCase.noteHeadingId}`)).toBeNull();
      expect(within(nav).queryByText(testCase.noteHeadingText)).toBeNull();
      expect(within(nav).queryByText(testCase.h4SampleText)).toBeNull();
      expect(nav.querySelector(`a[href="#${testCase.noteHeadingId}"]`)).toBeNull();

      // Two-pane layout: mobile collapsible aside on the right at lg, article on the left.
      const aside = container.querySelector('aside');
      expect(aside).not.toBeNull();
      expect(aside?.className.split(/\s+/)).toEqual(
        expect.arrayContaining([
          'mx-auto',
          'mb-6',
          'w-full',
          'max-w-3xl',
          'lg:order-2',
          'lg:mx-0',
          'lg:mb-0',
          'lg:max-w-none',
        ])
      );
      expect(aside).not.toHaveClass('hidden');
      expect(aside?.contains(nav)).toBe(true);
      const grid = aside?.parentElement;
      expect(grid).not.toBeNull();
      expect(grid?.className.split(/\s+/)).toEqual(
        expect.arrayContaining([
          'lg:grid',
          'lg:grid-cols-[minmax(0,1fr)_16rem]',
          'lg:gap-10',
        ])
      );
      const articleWrapper = Array.from(grid?.children ?? []).find((child) => child !== aside);
      expect(articleWrapper).toBeDefined();
      expect(articleWrapper?.classList.contains('lg:order-1')).toBe(true);

      // All 14 TOC links resolve to unique H2/H3 ids inside the DOM.
      const allLinks = Array.from(nav.querySelectorAll('a'));
      expect(allLinks).toHaveLength(14);
      const headingIds = Array.from(container.querySelectorAll('h2[id], h3[id]')).map(
        (heading) => heading.id
      );
      expect(headingIds).toHaveLength(15);
      expect(headingIds).toContain(testCase.noteHeadingId);
      expect(new Set(headingIds).size).toBe(headingIds.length);

      // Nested <ol>: 4 top-level H2 items; H3 items grouped under their H2.
      const topOl = nav.querySelector('ol');
      expect(topOl).not.toBeNull();
      const topItems = Array.from(topOl?.children ?? []).filter((child) => child.tagName === 'LI');
      expect(topItems).toHaveLength(4);

      const actualTopIds: string[] = [];
      let h3ItemCount = 0;
      for (const [groupIndex, group] of testCase.groups.entries()) {
        const item = topItems[groupIndex];
        expect(item).toBeDefined();
        if (!item) continue;
        const directChildren = Array.from(item.children);
        const link = directChildren.find((child) => child.tagName === 'A');
        expect(link).toBeDefined();
        expect(link?.getAttribute('href')).toBe(`#${group.id}`);
        actualTopIds.push(group.id);

        const heading = document.getElementById(group.id);
        expect(heading).not.toBeNull();
        expect(container.contains(heading)).toBe(true);
        expect(heading?.tagName).toBe('H2');
        expect(heading?.textContent).toBe(link?.textContent);

        const nestedOl = directChildren.find((child) => child.tagName === 'OL') ?? null;
        if (group.children.length === 0) {
          expect(nestedOl).toBeNull();
          continue;
        }
        expect(nestedOl).not.toBeNull();
        const nestedItems = Array.from(nestedOl?.children ?? []).filter(
          (child) => child.tagName === 'LI'
        );
        expect(nestedItems).toHaveLength(group.children.length);
        for (const [childIndex, childId] of group.children.entries()) {
          const childItem = nestedItems[childIndex];
          expect(childItem).toBeDefined();
          const childLink = Array.from(childItem?.children ?? []).find(
            (child) => child.tagName === 'A'
          );
          expect(childLink).toBeDefined();
          expect(childLink?.getAttribute('href')).toBe(`#${childId}`);
          h3ItemCount += 1;

          const childHeading = document.getElementById(childId);
          expect(childHeading).not.toBeNull();
          expect(container.contains(childHeading)).toBe(true);
          expect(childHeading?.tagName).toBe('H3');
          expect(childHeading?.textContent).toBe(childLink?.textContent);
        }
      }
      expect(actualTopIds).toEqual(testCase.groups.map((group) => group.id));
      expect(h3ItemCount).toBe(10);

      // In-body fragment links open in the same tab and resolve to guide headings.
      const body = container.querySelector<HTMLElement>('[data-slot="static-article-body"]');
      expect(body).not.toBeNull();
      if (!body) {
        throw new Error('Static article body not found');
      }
      const fragmentLinks = Array.from(body.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
      expect(fragmentLinks).toHaveLength(5);
      for (const fragmentLink of fragmentLinks) {
        const href = fragmentLink.getAttribute('href') ?? '';
        expect(href.length).toBeGreaterThan(1);
        expect(fragmentLink).not.toHaveAttribute('target');
        expect(fragmentLink).not.toHaveAttribute('rel');
        // Markdown link hrefs are URI-encoded by react-markdown, so decode before resolving.
        const rawFragment = href.slice(1);
        let fragmentId = rawFragment;
        try {
          fragmentId = decodeURIComponent(rawFragment);
        } catch {
          fragmentId = rawFragment;
        }
        const target = document.getElementById(fragmentId);
        expect(target, href).not.toBeNull();
        expect(container.contains(target)).toBe(true);
        expect(['H2', 'H3']).toContain(target?.tagName);
      }
      const fragmentHrefs = fragmentLinks.map((link) => {
        const href = link.getAttribute('href') ?? '';
        try {
          return `#${decodeURIComponent(href.slice(1))}`;
        } catch {
          return href;
        }
      });
      for (const expectedHref of testCase.bodyFragments) {
        expect(fragmentHrefs).toContain(expectedHref);
      }

      unmount();
    }
  });

  it('renders an about table of contents wired to headings and two-pane layout for ja and en', async () => {
    for (const testCase of ABOUT_TOC_CASES) {
      const ui = await AboutPage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      // Heading hierarchy: h1 1 / h2 4 (mapped from #) / h3 15 (mapped ## 5 + ### FAQ 10).
      expect(container.querySelectorAll('h1')).toHaveLength(1);
      expect(container.querySelectorAll('h2')).toHaveLength(4);
      expect(container.querySelectorAll('h3')).toHaveLength(15);
      expect(container.querySelectorAll('h4')).toHaveLength(0);

      // The TOC is a single nav landmark named by its visible title and contains no headings.
      const nav = screen.getByRole('navigation', { name: testCase.tocTitle });
      expect(nav.tagName).toBe('NAV');
      const labelledBy = nav.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      expect(document.getElementById(labelledBy ?? '')).toHaveTextContent(testCase.tocTitle);
      expect(within(nav).queryAllByRole('heading')).toHaveLength(0);

      // All 9 TOC links (4 H2 + 5 H3) are rendered; FAQ questions are excluded.
      const allLinks = Array.from(nav.querySelectorAll('a'));
      expect(allLinks).toHaveLength(9);
      expect(allLinks.some((link) => (link.textContent ?? '').startsWith('Q:'))).toBe(false);

      const topOl = nav.querySelector('ol');
      expect(topOl).not.toBeNull();
      const topItems = Array.from(topOl?.children ?? []).filter((child) => child.tagName === 'LI');
      expect(topItems).toHaveLength(4);

      let nestedCount = 0;
      for (const [groupIndex, group] of testCase.groups.entries()) {
        const item = topItems[groupIndex];
        expect(item).toBeDefined();
        if (!item) continue;
        const directChildren = Array.from(item.children);
        const link = directChildren.find((child) => child.tagName === 'A');
        expect(link).toBeDefined();
        expect(link?.getAttribute('href')).toBe(`#${group.id}`);
        expect(link?.textContent).toBe(group.text);

        const heading = document.getElementById(group.id);
        expect(heading).not.toBeNull();
        expect(container.contains(heading)).toBe(true);
        expect(heading?.tagName).toBe('H2');
        expect(heading?.textContent).toBe(group.text);

        const nestedOl = directChildren.find((child) => child.tagName === 'OL') ?? null;
        if (group.children.length === 0) {
          expect(nestedOl).toBeNull();
          continue;
        }
        expect(nestedOl).not.toBeNull();
        const nestedItems = Array.from(nestedOl?.children ?? []).filter(
          (child) => child.tagName === 'LI'
        );
        expect(nestedItems).toHaveLength(group.children.length);
        for (const [childIndex, child] of group.children.entries()) {
          const childItem = nestedItems[childIndex];
          expect(childItem).toBeDefined();
          const childLink = Array.from(childItem?.children ?? []).find(
            (nestedChild) => nestedChild.tagName === 'A'
          );
          expect(childLink).toBeDefined();
          expect(childLink?.getAttribute('href')).toBe(`#${child.id}`);
          expect(childLink?.textContent).toBe(child.text);
          nestedCount += 1;

          const childHeading = document.getElementById(child.id);
          expect(childHeading).not.toBeNull();
          expect(container.contains(childHeading)).toBe(true);
          expect(childHeading?.tagName).toBe('H3');
          expect(childHeading?.textContent).toBe(child.text);
        }
      }
      expect(nestedCount).toBe(5);

      // Every TOC anchor resolves to a heading inside the rendered page.
      for (const link of allLinks) {
        const href = link.getAttribute('href') ?? '';
        expect(href.startsWith('#')).toBe(true);
        let fragmentId = href.slice(1);
        try {
          fragmentId = decodeURIComponent(fragmentId);
        } catch {
          // Keep the raw fragment when percent-decoding fails.
        }
        const target = document.getElementById(fragmentId);
        expect(target, href).not.toBeNull();
        expect(container.contains(target)).toBe(true);
        expect(['H2', 'H3']).toContain(target?.tagName);
        expect(target?.textContent).toBe(link.textContent);
      }

      // Two-pane layout with the responsive collapsible aside wrapper.
      const aside = container.querySelector('aside');
      expect(aside).not.toBeNull();
      expect(aside?.className.split(/\s+/)).toEqual(
        expect.arrayContaining([
          'mx-auto',
          'mb-6',
          'w-full',
          'max-w-3xl',
          'lg:order-2',
          'lg:mx-0',
          'lg:mb-0',
          'lg:max-w-none',
        ])
      );
      expect(aside).not.toHaveClass('hidden');
      expect(aside?.contains(nav)).toBe(true);

      const grid = aside?.parentElement;
      expect(grid).not.toBeNull();
      expect(grid?.className.split(/\s+/)).toEqual(
        expect.arrayContaining(['lg:grid', 'lg:grid-cols-[minmax(0,1fr)_16rem]', 'lg:gap-10'])
      );
      const articleWrapper = Array.from(grid?.children ?? []).find((child) => child !== aside);
      expect(articleWrapper).toBeDefined();
      expect(articleWrapper?.classList.contains('lg:order-1')).toBe(true);
      expect(articleWrapper?.classList.contains('max-w-3xl')).toBe(true);

      unmount();
    }
  });

  it('does not render a table of contents or two-pane layout on terms and privacy pages', async () => {
    const pages = [
      { name: 'terms', renderPage: (locale: string) => TermsPage({ params: Promise.resolve({ locale }) }) },
      { name: 'privacy', renderPage: (locale: string) => PrivacyPage({ params: Promise.resolve({ locale }) }) },
    ];

    for (const locale of ['ja', 'en'] as const) {
      for (const page of pages) {
        const ui = await page.renderPage(locale);
        const { container, unmount } = render(ui);

        expect(screen.queryByRole('navigation'), page.name).toBeNull();
        expect(container.querySelector('nav'), page.name).toBeNull();
        expect(container.querySelector('aside'), page.name).toBeNull();

        const elements = Array.from(container.querySelectorAll('*'));
        expect(
          elements.some((element) => element.classList.contains('lg:grid')),
          page.name
        ).toBe(false);
        expect(
          elements.some((element) => element.classList.contains('lg:order-1')),
          page.name
        ).toBe(false);
        expect(
          elements.some((element) => element.classList.contains('lg:order-2')),
          page.name
        ).toBe(false);

        // Legal prose pages keep the single-column max-w-3xl article width.
        const proseWrapper = container.querySelector<HTMLElement>('.max-w-3xl');
        expect(proseWrapper, page.name).not.toBeNull();
        expect(proseWrapper?.className.split(/\s+/), page.name).toEqual(
          expect.arrayContaining(['mx-auto', 'w-full', 'max-w-3xl'])
        );

        unmount();
      }
    }
  });

  it('renders terms headings for ja and en', async () => {
    const cases = [
      { locale: 'ja', title: '利用規約', firstSection: '1. 利用規約への同意' },
      { locale: 'en', title: 'Terms of Service', firstSection: '1. Acceptance of Terms' },
    ] as const;

    for (const testCase of cases) {
      const ui = await TermsPage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      const h1s = container.querySelectorAll('h1');
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toHaveTextContent(testCase.title);

      const h2s = container.querySelectorAll('h2');
      expect(h2s).toHaveLength(6);
      expect(
        screen.getByRole('heading', { name: testCase.firstSection, level: 2 })
      ).toBeInTheDocument();

      expect(container.querySelectorAll('h3')).toHaveLength(0);
      expect(container.querySelectorAll('h4')).toHaveLength(0);

      unmount();
    }
  });

  it('renders privacy headings for ja and en', async () => {
    const cases = [
      { locale: 'ja', title: 'プライバシーポリシー', firstSection: '1. 収集する情報' },
      { locale: 'en', title: 'Privacy Policy', firstSection: '1. Information We Collect' },
    ] as const;

    for (const testCase of cases) {
      const ui = await PrivacyPage({ params: Promise.resolve({ locale: testCase.locale }) });
      const { container, unmount } = render(ui);

      const h1s = container.querySelectorAll('h1');
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toHaveTextContent(testCase.title);

      const h2s = container.querySelectorAll('h2');
      expect(h2s).toHaveLength(7);
      expect(
        screen.getByRole('heading', { name: testCase.firstSection, level: 2 })
      ).toBeInTheDocument();

      expect(container.querySelectorAll('h3')).toHaveLength(0);
      expect(container.querySelectorAll('h4')).toHaveLength(0);

      unmount();
    }
  });
});
