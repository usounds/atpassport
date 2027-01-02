// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@/test/utils';
import PrivacyPage, { generateMetadata as privacyMeta } from '../privacy/page';
import TermsPage, { generateMetadata as termsMeta } from '../terms/page';
import AboutPage from '../about/page';
import GuidePage, { generateMetadata as guideMeta } from '../developers/guide/page';
import { getMarkdownContent } from '@/lib/markdown';

vi.mock('@/lib/markdown', () => ({
  getMarkdownContent: vi.fn(),
}));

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
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

const RICH_MARKDOWN = [
  '## Section Two',
  '',
  '### Section Three',
  '',
  '#### Section Four',
  '',
  'Paragraph with **bold**, `inline`, [internal](/terms), and [external](https://example.com).',
  '',
  '> Quote line',
  '',
  '- Bullet one',
  '',
  '1. Number one',
  '',
  '| Col A | Col B |',
  '| --- | --- |',
  '| Val 1 | Val 2 |',
  '',
  '```ts',
  'const x = 1;',
  '```',
].join('\n');

const FIXTURE_H2_COUNT = RICH_MARKDOWN.split('\n').filter((line) => line.startsWith('## ')).length;

function expectSingleH1(container: HTMLElement, title: string) {
  const h1s = container.querySelectorAll('h1');
  expect(h1s).toHaveLength(1);
  expect(h1s[0]).toHaveTextContent(title);
  expect(screen.getByRole('heading', { name: title, level: 1 })).toBe(h1s[0]);
}

function expectMarkdownSemantics(container: HTMLElement) {
  const body = container.querySelector<HTMLElement>('[data-slot="static-article-body"]');
  expect(body).not.toBeNull();
  if (!body) {
    throw new Error('Static article body not found');
  }
  const scoped = within(body);

  expect(scoped.getByRole('heading', { name: 'Section Two', level: 2 })).toBeInTheDocument();
  expect(scoped.getByRole('heading', { name: 'Section Three', level: 3 })).toBeInTheDocument();
  expect(scoped.getByRole('heading', { name: 'Section Four', level: 4 })).toBeInTheDocument();

  const lists = scoped.getAllByRole('list');
  expect(lists).toHaveLength(2);
  const listItems = scoped.getAllByRole('listitem');
  expect(listItems).toHaveLength(2);
  expect(listItems[0]).toHaveTextContent('Bullet one');
  expect(listItems[1]).toHaveTextContent('Number one');

  expect(body.querySelectorAll('[style*="list-item"]')).toHaveLength(0);
  expect(body.querySelector('ul > div, ol > div')).toBeNull();
}

function expectBodyHeadingSpacing(
  container: HTMLElement,
  options: { h3HasScrollMargin: boolean; hasHeadingIds: boolean }
) {
  const body = container.querySelector<HTMLElement>('[data-slot="static-article-body"]');
  expect(body).not.toBeNull();
  if (!body) {
    throw new Error('Static article body not found');
  }
  const scoped = within(body);
  const h2 = scoped.getByRole('heading', { name: 'Section Two', level: 2 });
  const h3 = scoped.getByRole('heading', { name: 'Section Three', level: 3 });

  expect(h2).toHaveClass('scroll-mt-24');
  if (options.hasHeadingIds) {
    expect(h2.id).toBeTruthy();
    expect(h3.id).toBeTruthy();
    // TOC-target headings are programmatically focusable.
    expect(h2).toHaveAttribute('tabindex', '-1');
    expect(h3).toHaveAttribute('tabindex', '-1');
  } else {
    expect(h2).not.toHaveAttribute('id');
    expect(h3).not.toHaveAttribute('id');
    expect(h2).not.toHaveAttribute('tabindex');
    expect(h3).not.toHaveAttribute('tabindex');
  }

  if (options.h3HasScrollMargin) {
    expect(h3).toHaveClass('scroll-mt-24');
  } else {
    expect(h3).not.toHaveClass('scroll-mt-24');
  }
}

describe('Static markdown pages (Privacy, Terms, Developers Guide)', () => {
  it('renders PrivacyPage, TermsPage, and GuidePage with metadata in en and ja', async () => {
    for (const locale of ['en', 'ja'] as const) {
      vi.mocked(getMarkdownContent)
        .mockResolvedValueOnce({ data: { title: 'Privacy', last_updated: '2026-12-28' }, content: RICH_MARKDOWN })
        .mockResolvedValueOnce({ data: { title: 'Privacy', last_updated: '2026-12-28' }, content: RICH_MARKDOWN })
        .mockResolvedValueOnce({ data: { title: 'Terms', last_updated: '2026-12-28' }, content: RICH_MARKDOWN })
        .mockResolvedValueOnce({ data: { title: 'Terms', last_updated: '2026-12-28' }, content: RICH_MARKDOWN })
        .mockResolvedValueOnce({ data: { title: 'Guide', last_updated: '2026-12-28' }, content: RICH_MARKDOWN })
        .mockResolvedValueOnce({ data: { title: 'Guide', last_updated: '2026-12-28' }, content: RICH_MARKDOWN });

      const pMeta = await privacyMeta({ params: Promise.resolve({ locale }) });
      expect(pMeta.title).toBe('Privacy');
      const pUi = await PrivacyPage({ params: Promise.resolve({ locale }) });
      const { rerender, unmount, container } = render(pUi);
      expectSingleH1(container, 'Privacy');
      expectMarkdownSemantics(container);
      expectBodyHeadingSpacing(container, { h3HasScrollMargin: false, hasHeadingIds: false });
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(FIXTURE_H2_COUNT);
      expect(screen.getByRole('link', { name: 'external' })).toHaveAttribute('href', 'https://example.com');
      expect(screen.getByText('Val 1')).toBeInTheDocument();

      const tMeta = await termsMeta({ params: Promise.resolve({ locale }) });
      expect(tMeta.title).toBe('Terms');
      const tUi = await TermsPage({ params: Promise.resolve({ locale }) });
      rerender(tUi);
      expectSingleH1(container, 'Terms');
      expectMarkdownSemantics(container);
      expectBodyHeadingSpacing(container, { h3HasScrollMargin: false, hasHeadingIds: false });
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(FIXTURE_H2_COUNT);

      const gMeta = await guideMeta({ params: Promise.resolve({ locale }) });
      expect(gMeta.title).toBe('Guide');
      const gUi = await GuidePage({ params: Promise.resolve({ locale }) });
      rerender(gUi);
      expectSingleH1(container, 'Guide');
      expectMarkdownSemantics(container);
      expectBodyHeadingSpacing(container, { h3HasScrollMargin: true, hasHeadingIds: true });

      // Guide note: semantic section instead of an alert, with an H2 heading referenced by aria-labelledby.
      expect(screen.queryByRole('alert')).toBeNull();
      const noteSection = container.querySelector('section[aria-labelledby]');
      expect(noteSection).not.toBeNull();
      const noteTitleId = noteSection?.getAttribute('aria-labelledby');
      expect(noteTitleId).toBeTruthy();
      const noteTitle = document.getElementById(noteTitleId ?? '');
      expect(noteTitle).not.toBeNull();
      expect(noteTitle?.tagName).toBe('H2');
      const expectedNoteTitle =
        locale === 'ja'
          ? 'ドメイン確認まで含めて実装できます'
          : 'Add domain verification to the integration';
      expect(noteTitle).toHaveTextContent(expectedNoteTitle);
      expect(screen.getByRole('heading', { name: expectedNoteTitle, level: 2 })).toBe(noteTitle);

      // Guide H2 count: note heading (1) + fixture ## headings.
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1 + FIXTURE_H2_COUNT);

      const expectedCtaName = locale === 'ja' ? 'ドメインを確認する' : 'Verify a domain';
      const cta = screen.getByRole('link', { name: expectedCtaName });
      expect(cta.tagName).toBe('A');
      expect(cta).toHaveAttribute('href', `/${locale}/developers/verify`);
      expect(cta).not.toHaveAttribute('role', 'button');

      const jsonLdScript = document.querySelector('script[type="application/ld+json"]');
      expect(jsonLdScript).not.toBeNull();
      const jsonLd = JSON.parse(jsonLdScript?.textContent ?? '{}');
      expect(jsonLd['@type']).toBe('FAQPage');
      expect(jsonLd.mainEntity).toHaveLength(3);
      unmount();
    }
  });

  it('adds TOC ids, focus targets and headings classes on AboutPage', async () => {
    vi.mocked(getMarkdownContent).mockReset();
    vi.mocked(getMarkdownContent).mockResolvedValueOnce({
      data: { title: 'About', last_updated: '2026-12-28' },
      content: ['# First Section', '', '## Sub Section', '', '### FAQ Question'].join('\n'),
    });

    const ui = await AboutPage({ params: Promise.resolve({ locale: 'ja' }) });
    const { unmount } = render(ui);

    const headingFocusClass =
      'rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

    const first = screen.getByRole('heading', { name: 'First Section' });
    expect(first.tagName).toBe('H2');
    expect(first.className).toBe(
      `mt-8 mb-3 scroll-mt-24 font-heading text-xl leading-[1.4] font-bold first:mt-0 ${headingFocusClass}`
    );
    expect(first).toHaveAttribute('id', 'first-section');
    expect(first).toHaveClass('scroll-mt-24');
    expect(first).toHaveAttribute('tabindex', '-1');

    const sub = screen.getByRole('heading', { name: 'Sub Section' });
    expect(sub.tagName).toBe('H3');
    expect(sub.className).toBe(
      `mt-6 mb-2 text-lg leading-normal font-semibold first:mt-0 scroll-mt-24 ${headingFocusClass}`
    );
    expect(sub).toHaveAttribute('id', 'sub-section');
    expect(sub).toHaveClass('scroll-mt-24');
    expect(sub).toHaveAttribute('tabindex', '-1');

    const faq = screen.getByRole('heading', { name: 'FAQ Question' });
    expect(faq.tagName).toBe('H3');
    expect(faq.className).toBe(
      'mt-6 mb-2 text-lg leading-normal font-semibold first:mt-0'
    );
    expect(faq).not.toHaveClass('scroll-mt-24');
    expect(faq).not.toHaveAttribute('id');
    expect(faq).not.toHaveAttribute('tabindex');

    const nav = screen.getByRole('navigation', { name: '目次' });
    expect(nav).toBeInTheDocument();
    const tocLinks = within(nav).getAllByRole('link');
    expect(tocLinks.map((link) => link.getAttribute('href'))).toEqual([
      '#first-section',
      '#sub-section',
    ]);
    expect(within(nav).queryByText('FAQ Question')).toBeNull();

    unmount();
  });
});
