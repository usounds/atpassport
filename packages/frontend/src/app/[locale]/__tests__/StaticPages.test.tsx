// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import PrivacyPage, { generateMetadata as privacyMeta } from '../privacy/page';
import TermsPage, { generateMetadata as termsMeta } from '../terms/page';
import GuidePage, { generateMetadata as guideMeta } from '../developers/guide/page';
import { getMarkdownContent } from '@/lib/markdown';

vi.mock('@/lib/markdown', () => ({
  getMarkdownContent: vi.fn(),
}));

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => key),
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
      const { rerender, unmount } = render(pUi);
      expect(screen.getByRole('heading', { name: 'Privacy', level: 2 })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'external' })).toHaveAttribute('href', 'https://example.com');
      expect(screen.getByText('Val 1')).toBeInTheDocument();

      const tMeta = await termsMeta({ params: Promise.resolve({ locale }) });
      expect(tMeta.title).toBe('Terms');
      const tUi = await TermsPage({ params: Promise.resolve({ locale }) });
      rerender(tUi);
      expect(screen.getByRole('heading', { name: 'Terms', level: 2 })).toBeInTheDocument();

      const gMeta = await guideMeta({ params: Promise.resolve({ locale }) });
      expect(gMeta.title).toBe('Guide');
      const gUi = await GuidePage({ params: Promise.resolve({ locale }) });
      rerender(gUi);
      expect(screen.getByRole('heading', { name: 'Guide', level: 2 })).toBeInTheDocument();

      const jsonLdScript = document.querySelector('script[type="application/ld+json"]');
      expect(jsonLdScript).not.toBeNull();
      const jsonLd = JSON.parse(jsonLdScript?.textContent ?? '{}');
      expect(jsonLd['@type']).toBe('FAQPage');
      expect(jsonLd.mainEntity).toHaveLength(3);
      unmount();
    }
  });
});
