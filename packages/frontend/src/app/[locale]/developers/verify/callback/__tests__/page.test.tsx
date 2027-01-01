// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import { renderToString } from 'react-dom/server';
import CallbackPage from '../page';

const handlerState = vi.hoisted(() => ({ real: false }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

vi.mock('@/lib/oauth', () => ({
  initOAuth: vi.fn(),
}));

vi.mock('@atcute/oauth-browser-client', () => ({
  AuthorizationError: class AuthorizationError extends Error {},
  deleteStoredSession: vi.fn(),
  finalizeAuthorization: vi.fn(() => new Promise(() => {})),
  listStoredSessions: vi.fn(() => []),
}));

vi.mock('../CallbackHandler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../CallbackHandler')>();
  return {
    CallbackHandler: (props: { locale: string }) =>
      handlerState.real ? (
        <actual.CallbackHandler {...props} />
      ) : (
        <div data-testid="callback-handler">{props.locale}</div>
      ),
  };
});

describe('Verify CallbackPage', () => {
  beforeEach(() => {
    handlerState.real = false;
  });

  it('passes locale to OAuth-only CallbackHandler', async () => {
    const ui = await CallbackPage({
      params: Promise.resolve({ locale: 'en' }),
    });
    render(ui);
    expect(screen.getByTestId('callback-handler')).toHaveTextContent('en');
  });

  it('renders the waiting message in SSR output with the real CallbackHandler', async () => {
    handlerState.real = true;
    const ui = await CallbackPage({
      params: Promise.resolve({ locale: 'en' }),
    });
    const html = renderToString(ui);
    expect(html).toContain('authenticating_title');
  });
});
