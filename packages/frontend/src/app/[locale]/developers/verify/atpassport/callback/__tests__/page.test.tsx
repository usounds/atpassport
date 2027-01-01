// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { render, screen } from '@/test/utils';
import PassportCallbackPage from '../page';
import { headers } from 'next/headers';

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values && values.domain ? `${key}:${values.domain}:${values.pds}` : key,
}));

vi.mock('@/lib/oauth', () => ({
  initOAuth: vi.fn(),
}));

vi.mock('@atcute/oauth-browser-client', () => ({
  createAuthorizationUrl: vi.fn(),
}));

vi.mock('../PassportCallbackHandler', () => ({
  PassportCallbackHandler: ({ locale, parsedHandle }: { locale: string; parsedHandle: string | null }) => (
    <div data-testid="passport-callback-handler">{`${locale}:${parsedHandle ?? 'none'}`}</div>
  ),
}));

describe('Verify PassportCallbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(headers).mockResolvedValue({
      get: (name: string) => {
        if (name === 'host') return 'atpassport.net';
        if (name === 'x-forwarded-proto') return 'https';
        if (name === 'cookie') return '';
        return null;
      },
    } as unknown as Headers);
  });

  it('passes null parsedHandle without params and logs on invalid state', async () => {
    const ui1 = await PassportCallbackPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(ui1);
    expect(screen.getByTestId('passport-callback-handler')).toHaveTextContent('en:none');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ui2 = await PassportCallbackPage({
      params: Promise.resolve({ locale: 'ja' }),
      searchParams: Promise.resolve({ username: 'alice.bsky.social' }),
    });
    rerender(ui2);
    expect(screen.getByTestId('passport-callback-handler')).toHaveTextContent('ja:none');
    errSpy.mockRestore();
  });

  it('passes parsedHandle when username and matching atpstate cookie are valid', async () => {
    const state = 'valid-state-123';
    vi.mocked(headers).mockResolvedValue({
      get: (name: string) => {
        if (name === 'host') return 'atpassport.net';
        if (name === 'x-forwarded-proto') return 'https';
        if (name === 'cookie') return `__Host-atpstate=${state}`;
        return null;
      },
    } as unknown as Headers);

    const ui = await PassportCallbackPage({
      params: Promise.resolve({ locale: 'ja' }),
      searchParams: Promise.resolve({
        username: 'alice.bsky.social',
        did: 'did:plc:alice',
        pdsurl: 'https://bsky.social',
        atpstate: state,
      }),
    });
    render(ui);
    expect(screen.getByTestId('passport-callback-handler')).toHaveTextContent('ja:alice.bsky.social');
  });

  it('renders the waiting status from the real handler during SSR', async () => {
    vi.doUnmock('../PassportCallbackHandler');
    vi.resetModules();
    const { default: RealPassportCallbackPage } = await import('../page');

    const ui = await RealPassportCallbackPage({
      params: Promise.resolve({ locale: 'ja' }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToString(ui);

    expect(html.match(/authenticating_title/g) ?? []).toHaveLength(1);
    expect(html.match(/authenticating_message:atproto:PDS/g) ?? []).toHaveLength(1);
  });
});
