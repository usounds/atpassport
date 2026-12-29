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
  default: ({ locale, initialDomains }: { locale: string; initialDomains: { domain: string }[] }) => (
    <div data-testid="directory-client">{`${locale}:${initialDomains.length}`}</div>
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
});
