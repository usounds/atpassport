// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import CallbackPage from '../page';

vi.mock('../CallbackHandler', () => ({
  CallbackHandler: ({ locale }: { locale: string }) => (
    <div data-testid="callback-handler">{locale}</div>
  ),
}));

describe('Verify CallbackPage', () => {
  it('passes locale to OAuth-only CallbackHandler', async () => {
    const ui = await CallbackPage({
      params: Promise.resolve({ locale: 'en' }),
    });
    render(ui);
    expect(screen.getByTestId('callback-handler')).toHaveTextContent('en');
  });
});
