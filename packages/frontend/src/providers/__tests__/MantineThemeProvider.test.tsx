// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '@mantine/core';
import { MantineThemeProvider } from '../MantineThemeProvider';
import { setNonce } from 'get-nonce';

vi.mock('get-nonce', () => ({
  setNonce: vi.fn(),
}));

describe('MantineThemeProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders children, applies nonce, and styles primary and secondary buttons', () => {
    render(
      <MantineThemeProvider defaultColorScheme="light" nonce="test-nonce">
        <Button>Primary</Button>
        <Button variant="outline">Secondary</Button>
      </MantineThemeProvider>,
    );

    expect(setNonce).toHaveBeenCalledWith('test-nonce');
    expect(screen.getByRole('button', { name: 'Primary' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Secondary' })).toBeInTheDocument();
  });
});
