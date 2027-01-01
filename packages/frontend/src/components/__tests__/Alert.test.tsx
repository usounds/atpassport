// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

describe('Alert', () => {
  it('applies warning subtle tokens and icon color', () => {
    render(
      <Alert variant="warning">
        <svg aria-hidden="true" />
        <AlertTitle>Warning title</AlertTitle>
        <AlertDescription>Warning description</AlertDescription>
      </Alert>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass(
      'border-warning-border',
      'bg-warning-subtle',
      'text-warning-subtle-foreground',
      '[&>svg]:text-warning',
    );
  });

  it('applies success subtle tokens and icon color', () => {
    render(
      <Alert variant="success">
        <svg aria-hidden="true" />
        <AlertTitle>Success title</AlertTitle>
        <AlertDescription>Success description</AlertDescription>
      </Alert>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass(
      'border-success-border',
      'bg-success-subtle',
      'text-success-subtle-foreground',
      '[&>svg]:text-success',
    );
  });

  it('uses destructive subtle tokens without the old /90 opacity text', () => {
    render(
      <Alert variant="destructive">
        <svg aria-hidden="true" />
        <AlertTitle>Error title</AlertTitle>
        <AlertDescription>Error description</AlertDescription>
      </Alert>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass(
      'border-destructive-border',
      'bg-destructive-subtle',
      'text-destructive-subtle-foreground',
      '*:data-[slot=alert-description]:text-destructive-subtle-foreground',
      '[&>svg]:text-destructive',
    );
    expect(alert.className).not.toContain('text-destructive/90');
  });

  it('uses semibold title typography without tracking-tight', () => {
    render(
      <Alert>
        <AlertTitle>Title</AlertTitle>
      </Alert>,
    );

    const title = screen.getByText('Title');
    expect(title).toHaveAttribute('data-slot', 'alert-title');
    expect(title).toHaveClass('text-sm', 'font-semibold');
    expect(title).not.toHaveClass('font-medium');
    expect(title).not.toHaveClass('tracking-tight');
  });
});
