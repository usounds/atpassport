// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { getVerifiedDomainFromDb, type VerifiedDomain } from '@/lib/security';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';
import DirectoryDetailPage, { generateMetadata } from '../page';

const { directoryClientMock } = vi.hoisted(() => ({
  directoryClientMock: vi.fn((_props: {
    locale: string;
    initialDomains: unknown[];
    detail?: boolean;
  }) => null),
}));

vi.mock('@/i18n/routing', () => ({ routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' } }));
vi.mock('@/lib/security', () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock('@/lib/atstore-category-cache', () => ({ scheduleAtStoreCategoryRefresh: vi.fn() }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(async () => (key: string) => key) }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('not found'); },
  permanentRedirect: (path: string) => { throw new Error(path); },
}));
vi.mock('../../DirectoryClient', () => ({ default: directoryClientMock }));

const app: VerifiedDomain = {
  domain: 'public.example', verifiedByDid: 'did:plc:owner', verifiedAt: '2026-12-01',
  method: 'oauth', status: 'approved', isPublic: 'true', appName: 'Public App', description: 'Public description',
};
const props = { params: Promise.resolve({ locale: 'ja', domain: 'public.example' }) };

describe('directory detail page', () => {
  beforeEach(() => {
    vi.mocked(getVerifiedDomainFromDb).mockReset();
    vi.mocked(scheduleAtStoreCategoryRefresh).mockClear();
    directoryClientMock.mockClear();
  });

  it('generates canonical app metadata and renders the app in detail mode', async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(app);
    const metadata = await generateMetadata(props);
    expect(metadata).toMatchObject({
      title: 'Public App', description: 'Public description',
      alternates: { canonical: '/ja/directory/public.example' },
    });
    expect(getVerifiedDomainFromDb).toHaveBeenCalledWith('public.example', true);

    const ui = await DirectoryDetailPage(props);
    render(ui);

    expect(scheduleAtStoreCategoryRefresh).toHaveBeenCalledWith([app]);
    expect(directoryClientMock).toHaveBeenCalled();
    expect(directoryClientMock.mock.calls[0]?.[0]).toEqual({
      locale: 'ja',
      initialDomains: [app],
      detail: true,
    });
  });

  it('does not expose private or unknown apps in content or metadata', async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({ ...app, isPublic: 'false' });
    await expect(generateMetadata(props)).resolves.toEqual({ robots: { index: false, follow: false } });
    await expect(DirectoryDetailPage(props)).rejects.toThrow('not found');
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
    await expect(DirectoryDetailPage(props)).rejects.toThrow('not found');
  });

  it('permanently redirects non-canonical domain casing to the canonical URL', async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(app);
    await expect(
      DirectoryDetailPage({ params: Promise.resolve({ locale: 'ja', domain: 'Public.Example' }) }),
    ).rejects.toThrow('/ja/directory/public.example');
    expect(scheduleAtStoreCategoryRefresh).not.toHaveBeenCalled();
    expect(directoryClientMock).not.toHaveBeenCalled();
  });
});
