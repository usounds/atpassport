// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import MockPDSPage from '../page';

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  searchParams: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => mocks.searchParams,
  useRouter: () => ({ back: mocks.back }),
  notFound: () => mocks.notFound(),
}));

const ORIGIN = 'http://localhost:3001';

function setLocation() {
  Object.defineProperty(window, 'location', {
    value: {
      origin: ORIGIN,
      host: 'localhost:3001',
      hostname: 'localhost',
      port: '3001',
      protocol: 'http:',
      href: `${ORIGIN}/en/developers/verify/mock-pds`,
      hash: '',
      pathname: '/en/developers/verify/mock-pds',
      search: '',
      assign: vi.fn(),
    },
    configurable: true,
  });
}

function setParams(params: Record<string, string>) {
  mocks.searchParams = new URLSearchParams(params);
}

describe('Mock PDS page', () => {
  beforeEach(() => {
    mocks.back = vi.fn();
    mocks.notFound = vi.fn(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
    mocks.searchParams = new URLSearchParams();
    setLocation();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('renders the same undetermined state on the server for a valid redirect URI', () => {
    setParams({
      redirect_uri: `${ORIGIN}/en/oauth/callback?foo=bar#frag`,
      client_id: 'https://pds.example/client-metadata.json',
    });

    const html = renderToStaticMarkup(<MockPDSPage />);

    expect(html).not.toContain('Security Warning');
    expect(html).not.toContain('role="alert"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Approve/);
  });

  it('renders a single h1, description, and request details in order', async () => {
    setParams({
      client_id: 'https://pds.example/client-metadata.json',
      redirect_uri: '/en/developers/verify/atpassport/callback',
      scope: 'atproto transition:generic',
      login_hint: 'alice.bsky.social',
    });

    render(<MockPDSPage />);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Mock PDS (E2E Test)');
    expect(headings[0]).toHaveClass('font-heading');

    expect(screen.getByText('This is a mock OAuth provider for testing purposes.')).toBeInTheDocument();

    const labels = screen.getAllByRole('term').map((el) => el.textContent);
    expect(labels).toEqual([
      'Client ID:',
      'Redirect URI:',
      'Requested Scopes:',
      'Login Hint (Handle):',
    ]);

    expect(screen.getByText('https://pds.example/client-metadata.json')).toBeInTheDocument();
    expect(screen.getByText('/en/developers/verify/atpassport/callback')).toBeInTheDocument();
    expect(screen.getByText('atproto transition:generic')).toBeInTheDocument();
    expect(screen.getByText('alice.bsky.social')).toBeInTheDocument();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('omits the login hint row when login_hint is absent', () => {
    setParams({ redirect_uri: '/callback' });

    render(<MockPDSPage />);

    expect(screen.queryByText('Login Hint (Handle):')).not.toBeInTheDocument();
    expect(screen.getAllByRole('term').map((el) => el.textContent)).toEqual([
      'Client ID:',
      'Redirect URI:',
      'Requested Scopes:',
    ]);
  });

  it('shows the security warning and disables Approve for a cross-origin redirect URI', async () => {
    setParams({ redirect_uri: 'https://evil.example/callback' });

    render(<MockPDSPage />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Security Warning');
    expect(alert).toHaveTextContent(
      'The provided redirect URI is invalid. Only URLs on the same origin as this page are permitted.'
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('shows the security warning and disables Approve for an unparseable redirect URI', async () => {
    setParams({ redirect_uri: 'http://[::1' });

    render(<MockPDSPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Security Warning');
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('shows no alert but disables Approve when redirect_uri is missing or empty', () => {
    const { unmount } = render(<MockPDSPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    unmount();

    setParams({ redirect_uri: '' });
    render(<MockPDSPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('calls router.back() when Cancel is clicked', () => {
    setParams({ redirect_uri: '/callback' });

    render(<MockPDSPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(mocks.back).toHaveBeenCalledTimes(1);
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('approves a relative same-origin redirect, keeping path, query, and hash', async () => {
    setParams({
      redirect_uri: '/en/developers/verify/atpassport/callback?existing=1#section',
      state: 'state-123',
    });

    render(<MockPDSPage />);
    const approve = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => {
      expect(approve).toBeEnabled();
    });
    fireEvent.click(approve);

    const assign = vi.mocked(window.location.assign);
    expect(assign).toHaveBeenCalledTimes(1);
    const target = new URL(assign.mock.calls[0][0] as string);
    expect(target.origin).toBe(ORIGIN);
    expect(target.pathname).toBe('/en/developers/verify/atpassport/callback');
    expect(target.searchParams.get('existing')).toBe('1');
    expect(target.searchParams.get('code')).toBe('mock-auth-code-12345');
    expect(target.searchParams.get('state')).toBe('state-123');
    expect(target.hash).toBe('#section');
  });

  it('approves an absolute same-origin redirect and sets an empty state when missing', async () => {
    setParams({
      redirect_uri: `${ORIGIN}/en/callback?existing=1#frag`,
    });

    render(<MockPDSPage />);
    const approve = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => {
      expect(approve).toBeEnabled();
    });
    fireEvent.click(approve);

    const assign = vi.mocked(window.location.assign);
    expect(assign).toHaveBeenCalledTimes(1);
    const target = new URL(assign.mock.calls[0][0] as string);
    expect(target.origin).toBe(ORIGIN);
    expect(target.pathname).toBe('/en/callback');
    expect(target.searchParams.get('existing')).toBe('1');
    expect(target.searchParams.has('code')).toBe(true);
    expect(target.searchParams.get('code')).toBe('mock-auth-code-12345');
    expect(target.searchParams.has('state')).toBe(true);
    expect(target.searchParams.get('state')).toBe('');
    expect(target.hash).toBe('#frag');
  });

  it('does not call assign when Approve is disabled', () => {
    setParams({ redirect_uri: 'javascript:alert(1)' });

    render(<MockPDSPage />);
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    fireEvent.click(approve);

    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('calls notFound in production unless NEXT_PUBLIC_ENABLE_MOCK_PDS is true', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setParams({ redirect_uri: '/callback' });

    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_ENABLE_MOCK_PDS', '');

    expect(() => render(<MockPDSPage />)).toThrow('NEXT_NOT_FOUND');
    expect(mocks.notFound).toHaveBeenCalled();
    errorSpy.mockRestore();

    mocks.notFound.mockClear();
    vi.stubEnv('NEXT_PUBLIC_ENABLE_MOCK_PDS', 'true');

    render(<MockPDSPage />);
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Mock PDS (E2E Test)' })).toBeInTheDocument();
  });
});
