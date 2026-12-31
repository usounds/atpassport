// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import DirectoryPage, { generateMetadata } from '../page';
import { getPublicVerifiedDomains } from '@/lib/security';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/lib/security', () => ({
  getPublicVerifiedDomains: vi.fn(),
}));

vi.mock('@/lib/atstore-category-cache', () => ({
  scheduleAtStoreCategoryRefresh: vi.fn(),
}));

vi.mock('@/i18n/routing', () => ({
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('../DirectoryClient', () => ({
  default: ({ locale, initialDomains, initialTags }: {
    locale: string;
    initialDomains: { domain: string }[];
    initialTags?: string[];
  }) => (
    <div data-testid="directory-client" data-tags={JSON.stringify(initialTags ?? [])}>
      {`${locale}:${initialDomains.length}`}
    </div>
  ),
}));

describe('DirectoryPage', () => {
  it('generates metadata and renders DirectoryClient after scheduling cache refresh', async () => {
    const domains = [
      {
        domain: 'app.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved' as const,
        verifiedAt: '2026-12-01T00:00:00Z',
        method: 'oauth' as const,
      },
    ];
    vi.mocked(getPublicVerifiedDomains).mockResolvedValueOnce(domains);

    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'ja' }) });
    expect(meta.title).toBe('title');
    expect(meta.description).toBe('description');

    const ui = await DirectoryPage({ params: Promise.resolve({ locale: 'ja' }) });
    render(ui);

    expect(scheduleAtStoreCategoryRefresh).toHaveBeenCalledWith(domains);
    expect(screen.getByRole('heading', { name: 'title', level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('directory-client')).toHaveTextContent('ja:1');
  });

  it('normalizes tag search params with the same rules as app tags', async () => {
    const domains = [
      {
        domain: 'app.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved' as const,
        verifiedAt: '2026-12-01T00:00:00Z',
        method: 'oauth' as const,
      },
    ];
    vi.mocked(getPublicVerifiedDomains).mockResolvedValueOnce(domains);
    const longTag = 'a'.repeat(51);
    const manyTags = Array.from({ length: 31 }, (_, index) => `tag-${String(index + 1).padStart(2, '0')}`);
    const tags = [' Social ', 'SOCIAL', longTag, ...manyTags];

    const ui = await DirectoryPage({
      params: Promise.resolve({ locale: 'ja' }),
      searchParams: Promise.resolve({ tag: tags }),
    });
    render(ui);

    const normalized = JSON.parse(
      screen.getByTestId('directory-client').getAttribute('data-tags') ?? '[]',
    ) as string[];
    expect(normalized).toHaveLength(30);
    expect(normalized).toContain('social');
    expect(normalized).not.toContain('Social');
    expect(normalized).not.toContain(longTag);
    expect(normalized).toContain('tag-29');
    expect(normalized).not.toContain('tag-30');
    expect(normalized).not.toContain('tag-31');
  });
});
