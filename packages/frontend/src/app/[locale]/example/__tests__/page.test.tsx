// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import ExamplePage from '../page';
import { headers } from 'next/headers';

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

vi.mock('../ExampleAppClient', () => ({
  ExampleAppClient: ({ initialResult, initialError }: { initialResult: { username?: string } | null; initialError: string | null }) => (
    <div data-testid="example-client">{`${initialResult?.username ?? 'none'}:${initialError ?? 'ok'}`}</div>
  ),
}));

describe('ExamplePage', () => {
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

  it('renders without callback params and parses error callback params', async () => {
    const emptyUi = await ExamplePage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(emptyUi);
    expect(screen.getByTestId('example-client')).toHaveTextContent('none:ok');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const errUi = await ExamplePage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({ error: 'access_denied' }),
    });
    rerender(errUi);
    expect(screen.getByTestId('example-client')).toHaveTextContent('none:missing_state');
    errSpy.mockRestore();
  });
});
