// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { getVerifiedDomainFromDb, type VerifiedDomain } from '@/lib/security';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';
import DirectoryDetailPage, { generateMetadata } from '../page';

vi.mock('@/i18n/routing', () => ({ routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' } }));
vi.mock('@/lib/security', () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock('@/lib/atstore-category-cache', () => ({ scheduleAtStoreCategoryRefresh: vi.fn() }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(async () => (key: string) => key) }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('not found'); },
  permanentRedirect: (path: string) => { throw new Error(path); },
}));
vi.mock('../../DirectoryClient', () => ({ default: () => null }));

const app: VerifiedDomain = {
  domain: 'public.example', verifiedByDid: 'did:plc:owner', verifiedAt: '2026-12-01',
  method: 'oauth', status: 'approved', isPublic: 'true', appName: 'Public App', description: 'Public description',
};
const props = { params: Promise.resolve({ locale: 'ja', domain: 'public.example' }) };

describe('directory detail page', () => {
  it('generates canonical app metadata for public apps', async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(app);
    const metadata = await generateMetadata(props);
    expect(metadata).toMatchObject({
      title: 'Public App', description: 'Public description',
      alternates: { canonical: '/ja/directory/public.example' },
    });
    expect(getVerifiedDomainFromDb).toHaveBeenCalledWith('public.example', true);
    await DirectoryDetailPage(props);
    expect(scheduleAtStoreCategoryRefresh).toHaveBeenCalledWith([app]);
  });

  it('does not expose private or unknown apps in content or metadata', async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({ ...app, isPublic: 'false' });
    await expect(generateMetadata(props)).resolves.toEqual({ robots: { index: false, follow: false } });
    await expect(DirectoryDetailPage(props)).rejects.toThrow('not found');
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
    await expect(DirectoryDetailPage(props)).rejects.toThrow('not found');
  });
});
