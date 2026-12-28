// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import AddPage from '../page';
import { resolveIdentity } from '@/lib/atproto-server';
import { getSessionUuid } from '@/lib/session';
import { getAssociations } from '@/lib/models';
import { getProfile } from '@/lib/atproto';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  routing: { locales: ['en', 'ja', 'pt', 'de', 'fr', 'es'], defaultLocale: 'en' },
}));

vi.mock('@/lib/atproto-server', () => ({
  resolveIdentity: vi.fn(),
}));

vi.mock('@/lib/session', () => ({
  getSessionUuid: vi.fn(),
}));

vi.mock('@/lib/models', () => ({
  getAssociations: vi.fn(),
}));

vi.mock('@/lib/atproto', () => ({
  getProfile: vi.fn(),
}));

vi.mock('../AddHandleClient', () => ({
  AddHandleClient: ({ handle, isAlreadyRegistered, needsConsent }: { handle: string; isAlreadyRegistered: boolean; needsConsent: boolean }) => (
    <div data-testid="add-handle-client">{`${handle}:${isAlreadyRegistered}:${needsConsent}`}</div>
  ),
}));

describe('AddPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles missing handle, invalid callback, and unresolved handle', async () => {
    const missingUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(missingUi);
    expect(screen.getByText('invalid_handle')).toBeInTheDocument();

    const badCbUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social', callback: 'http://bad.example/cb' }),
    });
    rerender(badCbUi);
    expect(screen.getByText(/HTTPS is required/i)).toBeInTheDocument();

    vi.mocked(resolveIdentity).mockResolvedValueOnce(null);
    const unresolvedUi = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'unknown.example' }),
    });
    rerender(unresolvedUi);
    expect(screen.getByText('invalid_handle')).toBeInTheDocument();
  });

  it('renders resolved profile and AddHandleClient', async () => {
    vi.mocked(resolveIdentity).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      pdsUrl: 'https://bsky.social',
    });
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: 'uuid-1', did: 'did:plc:alice', handle: 'alice.bsky.social', pdsUrl: 'https://bsky.social', createdAt: 'now' },
    ]);
    vi.mocked(getProfile).mockResolvedValueOnce({
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      displayName: 'Alice',
    } as any);

    const ui = await AddPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ handle: 'alice.bsky.social', callback: 'https://app.example/cb', atpstate: 'st' }),
    });
    render(ui);

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByTestId('add-handle-client')).toHaveTextContent('alice.bsky.social:true:false');
  });
});
