// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import DeveloperVerifyPage, { generateMetadata } from '../page';
import { getPublicVerifiedDomains } from '@/lib/security';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/lib/security', () => ({
  getPublicVerifiedDomains: vi.fn(),
}));

vi.mock('@/i18n/routing', () => ({
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('../DeveloperPortal', () => ({
  DeveloperPortal: ({ locale, categories }: { locale: string; categories: string[] }) => (
    <div data-testid="developer-portal">{`${locale}:${categories.join(',')}`}</div>
  ),
}));

describe('DeveloperVerifyPage', () => {
  it('generates noindex metadata and passes deduplicated categories to DeveloperPortal', async () => {
    vi.mocked(getPublicVerifiedDomains).mockResolvedValueOnce([
      {
        domain: 'a.example',
        verifiedByDid: 'did:plc:1',
        status: 'approved',
        verifiedAt: '2026-12-01T00:00:00Z',
        method: 'oauth',
        categorySlugs: ['apps/bluesky', 'tools'],
      },
      {
        domain: 'b.example',
        verifiedByDid: 'did:plc:2',
        status: 'approved',
        verifiedAt: '2026-12-01T00:00:00Z',
        method: 'oauth',
        categorySlugs: ['tools', 'social'],
      },
    ]);

    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(meta.title).toBe('title');
    expect(meta.robots).toEqual({ index: false, follow: false });

    const ui = await DeveloperVerifyPage({ params: Promise.resolve({ locale: 'en' }) });
    render(ui);

    expect(screen.getByTestId('developer-portal')).toHaveTextContent('en:apps/bluesky,tools,social');
  });
});
