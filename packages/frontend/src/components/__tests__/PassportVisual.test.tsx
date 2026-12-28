// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import { PassportVisual } from '../PassportVisual';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

describe('PassportVisual', () => {
  it('renders Alice passport with departure stamps', async () => {
    const ui = await PassportVisual({ apps: ['AppOne', 'AppTwo', 'AppThree', 'AppFour'] });
    render(ui);

    const img = screen.getByRole('img', { name: 'mock_label' });
    expect(img).toBeInTheDocument();
    expect(screen.getByText('AppOne')).toBeInTheDocument();
    expect(screen.getByText('AppTwo')).toBeInTheDocument();
    expect(screen.getByText('AppThree')).toBeInTheDocument();
    expect(screen.queryByText('AppFour')).not.toBeInTheDocument();
  });

  it('renders blank passport when blank=true', async () => {
    const ui = await PassportVisual({ blank: true });
    const { container } = render(ui);

    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
  });
});
