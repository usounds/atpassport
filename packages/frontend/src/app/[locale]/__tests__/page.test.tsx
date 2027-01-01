// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import HomePage, { generateMetadata } from '../page';
import { getSessionUuid } from '@/lib/session';
import { getAssociations } from '@/lib/models';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({
    children,
    href,
    locale,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
    locale?: string;
    [key: string]: unknown;
  }) => {
    void rest;
    return <a href={`/${locale ?? 'en'}${href}`}>{children}</a>;
  },
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('@/lib/session', () => ({
  getSessionUuid: vi.fn(),
}));

vi.mock('@/lib/models', () => ({
  getAssociations: vi.fn(),
}));

vi.mock('@/components/ExtensionSection', () => ({
  ExtensionSection: () => <div data-testid="extension-section" />,
}));

vi.mock('@/components/PassportVisual', () => ({
  PassportVisual: () => <div data-testid="passport-visual" />,
}));

describe('HomePage', () => {
  it('generates metadata and renders CTA for guest and registered visitors', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(meta.title).toBe('title');

    vi.mocked(getSessionUuid).mockResolvedValueOnce(null);
    const guestUi = await HomePage({ params: Promise.resolve({ locale: 'en' }) });
    const { rerender, container } = render(guestUi);
    expect(container.querySelectorAll('[data-reveal]')).toHaveLength(4);
    expect(screen.getAllByRole('link', { name: 'get_started' })[0]).toHaveAttribute('href', '/en/handles?register=1');
    const guestDirectoryLinks = screen.getAllByRole('link', { name: 'browse_apps' });
    expect(guestDirectoryLinks.length).toBeGreaterThan(0);
    for (const link of guestDirectoryLinks) {
      expect(link).toHaveAttribute('href', '/en/directory');
    }

    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: 'uuid-1', did: 'did:plc:1', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' },
    ]);
    const memberUi = await HomePage({ params: Promise.resolve({ locale: 'ja' }) });
    rerender(memberUi);
    expect(screen.getAllByRole('link', { name: 'open_handles' })[0]).toHaveAttribute('href', '/ja/handles');
    const memberDirectoryLinks = screen.getAllByRole('link', { name: 'browse_apps' });
    expect(memberDirectoryLinks.length).toBeGreaterThan(0);
    for (const link of memberDirectoryLinks) {
      expect(link).toHaveAttribute('href', '/ja/directory');
    }
  });
});
