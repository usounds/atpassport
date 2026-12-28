// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@/test/utils';
import { DeveloperLoginClient } from '../DeveloperLoginClient';
import { CallbackHandler } from '../callback/CallbackHandler';

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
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
  createAuthorizationUrl: vi.fn(),
  finalizeAuthorization: vi.fn(),
}));

vi.mock('@/lib/actions', () => ({
  registerHandle: vi.fn(),
  initializeSession: vi.fn(),
}));

describe('Developer verify client components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/en/developers/verify');
  });

  it('renders DeveloperLoginClient and checks callback on mount', () => {
    render(<DeveloperLoginClient />);
    expect(screen.getByText('auth_required')).toBeInTheDocument();
  });

  it('renders CallbackHandler and redirects back when neither hash nor handle is present', async () => {
    render(<CallbackHandler locale="en" parsedHandle={null} />);
    expect(screen.getByText('authenticating_title')).toBeInTheDocument();

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/en/developers/verify');
    });
  });
});
