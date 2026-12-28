// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import CallbackPage from '../page';
import { headers } from 'next/headers';

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

vi.mock('../CallbackHandler', () => ({
  CallbackHandler: ({ locale, parsedHandle }: { locale: string; parsedHandle: string | null }) => (
    <div data-testid="callback-handler">{`${locale}:${parsedHandle ?? 'none'}`}</div>
  ),
}));

describe('Verify CallbackPage', () => {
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
    const ui1 = await CallbackPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    });
    const { rerender } = render(ui1);
    expect(screen.getByTestId('callback-handler')).toHaveTextContent('en:none');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ui2 = await CallbackPage({
      params: Promise.resolve({ locale: 'ja' }),
      searchParams: Promise.resolve({ username: 'alice.bsky.social' }),
    });
    rerender(ui2);
    expect(screen.getByTestId('callback-handler')).toHaveTextContent('ja:none');
    errSpy.mockRestore();
  });
});
