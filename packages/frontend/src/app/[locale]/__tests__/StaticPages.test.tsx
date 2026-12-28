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

describe('Static markdown pages (Privacy, Terms, Developers Guide)', () => {
  it('renders PrivacyPage, TermsPage, and GuidePage with metadata', async () => {
    vi.mocked(getMarkdownContent)
      .mockResolvedValueOnce({ data: { title: 'Privacy', last_updated: '2026-12-28' }, content: '# Privacy\n\nDetails [link](/terms)' })
      .mockResolvedValueOnce({ data: { title: 'Privacy', last_updated: '2026-12-28' }, content: '# Privacy\n\nDetails [link](/terms)' })
      .mockResolvedValueOnce({ data: { title: 'Terms', last_updated: '2026-12-28' }, content: '# Terms\n\n- Rule 1' })
      .mockResolvedValueOnce({ data: { title: 'Terms', last_updated: '2026-12-28' }, content: '# Terms\n\n- Rule 1' })
      .mockResolvedValueOnce({ data: { title: 'Guide', last_updated: '2026-12-28' }, content: '# Guide\n\n```ts\nconst x = 1;\n```' })
      .mockResolvedValueOnce({ data: { title: 'Guide', last_updated: '2026-12-28' }, content: '# Guide\n\n```ts\nconst x = 1;\n```' });

    const pMeta = await privacyMeta({ params: Promise.resolve({ locale: 'en' }) });
    expect(pMeta.title).toBe('Privacy');
    const pUi = await PrivacyPage({ params: Promise.resolve({ locale: 'en' }) });
    const { rerender } = render(pUi);
    expect(screen.getByRole('heading', { name: 'Privacy', level: 2 })).toBeInTheDocument();

    const tMeta = await termsMeta({ params: Promise.resolve({ locale: 'en' }) });
    expect(tMeta.title).toBe('Terms');
    const tUi = await TermsPage({ params: Promise.resolve({ locale: 'en' }) });
    rerender(tUi);
    expect(screen.getByRole('heading', { name: 'Terms', level: 2 })).toBeInTheDocument();

    const gMeta = await guideMeta({ params: Promise.resolve({ locale: 'en' }) });
    expect(gMeta.title).toBe('Guide');
    const gUi = await GuidePage({ params: Promise.resolve({ locale: 'en' }) });
    rerender(gUi);
    expect(screen.getByRole('heading', { name: 'Guide', level: 2 })).toBeInTheDocument();

    const jsonLdScript = document.querySelector('script[type="application/ld+json"]');
    expect(jsonLdScript).not.toBeNull();
    const jsonLd = JSON.parse(jsonLdScript?.textContent ?? '{}');
    expect(jsonLd['@type']).toBe('FAQPage');
    expect(jsonLd.mainEntity).toHaveLength(3);
  });
});
