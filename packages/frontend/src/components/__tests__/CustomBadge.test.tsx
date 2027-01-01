// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/utils';
import { CustomBadge } from '../CustomBadge';

function getBadge(text: string) {
  const badge = screen.getByText(text);
  expect(badge).toHaveAttribute('data-slot', 'badge');
  return badge;
}

describe('CustomBadge', () => {
  it('maps light blue and gray to the secondary badge variant', () => {
    render(
      <>
        <CustomBadge variant="light" color="blue">Category</CustomBadge>
        <CustomBadge variant="light" color="gray">Unset</CustomBadge>
      </>,
    );

    expect(getBadge('Category')).toHaveAttribute('data-variant', 'secondary');
    expect(getBadge('Unset')).toHaveAttribute('data-variant', 'secondary');
  });

  it('maps light teal, orange, and red to semantic variants', () => {
    render(
      <>
        <CustomBadge variant="light" color="teal">Ready</CustomBadge>
        <CustomBadge variant="light" color="orange">Missing</CustomBadge>
        <CustomBadge variant="light" color="red">Error</CustomBadge>
      </>,
    );

    expect(getBadge('Ready')).toHaveAttribute('data-variant', 'success');
    expect(getBadge('Missing')).toHaveAttribute('data-variant', 'warning');
    const error = getBadge('Error');
    expect(error).toHaveAttribute('data-variant', 'outline');
    expect(error).toHaveClass(
      'border-destructive-border',
      'bg-destructive-subtle',
      'text-destructive-subtle-foreground',
    );
  });

  it('maps filled blue and gray to the primary tint info variant', () => {
    render(
      <>
        <CustomBadge variant="filled" color="blue">Selected category</CustomBadge>
        <CustomBadge variant="filled" color="gray">Selected tag</CustomBadge>
      </>,
    );

    expect(getBadge('Selected category')).toHaveAttribute('data-variant', 'info');
    expect(getBadge('Selected category')).toHaveClass(
      'border-primary/20',
      'bg-primary/10',
      'text-primary',
    );
    expect(getBadge('Selected tag')).toHaveAttribute('data-variant', 'info');
  });

  it('renders dot badges as outline variants with an aria-hidden colored dot', () => {
    render(
      <>
        <CustomBadge variant="dot" color="teal">Public</CustomBadge>
        <CustomBadge variant="dot" color="gray">Private</CustomBadge>
        <CustomBadge variant="dot" color="blue">Info</CustomBadge>
        <CustomBadge variant="dot" color="orange">Warning</CustomBadge>
        <CustomBadge variant="dot" color="red">Danger</CustomBadge>
      </>,
    );

    const cases = [
      ['Public', 'bg-success'],
      ['Private', 'bg-muted-foreground'],
      ['Info', 'bg-primary'],
      ['Warning', 'bg-warning'],
      ['Danger', 'bg-destructive'],
    ] as const;

    for (const [text, dotClass] of cases) {
      const badge = getBadge(text);
      expect(badge).toHaveAttribute('data-variant', 'outline');
      expect(badge).toHaveClass('gap-1.5');
      const dot = badge.querySelector('span[aria-hidden="true"]');
      expect(dot).not.toBeNull();
      expect(dot).toHaveClass(dotClass, 'size-2', 'rounded-full');
    }
  });

  it('forwards className and style to the rendered badge', () => {
    const { container } = render(
      <CustomBadge variant="light" color="blue" className="custom-class" style={{ marginTop: 4 }}>
        Styled
      </CustomBadge>,
    );

    const badge = getBadge('Styled');
    expect(badge).toHaveClass('custom-class');
    expect(badge).toHaveStyle({ marginTop: '4px' });
    expect(badge.outerHTML).not.toContain('mantine');
    expect(container.querySelector('[data-slot="badge"]')).toBe(badge);
  });
});
