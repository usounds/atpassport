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
  it('maps light blue and gray to a readable secondary badge variant', () => {
    render(
      <>
        <CustomBadge variant="light" color="blue">Category</CustomBadge>
        <CustomBadge variant="light" color="gray">Unset</CustomBadge>
      </>,
    );

    for (const text of ['Category', 'Unset']) {
      const badge = getBadge(text);
      expect(badge).toHaveAttribute('data-variant', 'secondary');
      expect(badge).toHaveClass(
        'border-foreground/15',
        'bg-secondary',
        'text-foreground/80',
      );
    }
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

  it('maps filled blue and gray to the subtle primary tint info variant', () => {
    render(
      <>
        <CustomBadge variant="filled" color="blue">Selected category</CustomBadge>
        <CustomBadge variant="filled" color="gray">Selected tag</CustomBadge>
      </>,
    );

    for (const text of ['Selected category', 'Selected tag']) {
      const badge = getBadge(text);
      expect(badge).toHaveAttribute('data-variant', 'info');
      expect(badge).toHaveClass(
        'border-primary/40',
        'bg-primary/10',
        'text-primary',
      );
      expect(badge).not.toHaveClass('bg-primary/5');
    }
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
      expect(badge).toHaveClass(
        'gap-1.5',
        'border-foreground/15',
        'bg-transparent',
        'text-foreground/80',
      );
      if (text === 'Private') {
        expect(badge).not.toHaveClass('bg-secondary/60', 'border-foreground/30');
      }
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
