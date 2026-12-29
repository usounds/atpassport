import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { AtPassport } from '../core';
import { AtPassportUI, AtPassportIcon, AtPassportButton } from '../ui';
import '@testing-library/jest-dom';

describe('AtPassportUI', () => {
  it('contains expected language keys', () => {
    expect(AtPassportUI.ja).toBeDefined();
    expect(AtPassportUI.en).toBeDefined();
    expect(AtPassportUI.ja.title).toBeDefined();
    expect(AtPassportUI.ja.add).toBeDefined();
  });

  it('contains icon definitions', () => {
    expect(AtPassportUI.iconSvg).toContain('<svg');
    expect(AtPassportUI.getIconSvg(256)).toContain('width="256"');
  });
});

describe('AtPassportIcon', () => {
  it('renders without crashing', () => {
    const { container } = render(<AtPassportIcon size={48} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeDefined();
    expect(svg).toHaveAttribute('width', '48');
    expect(svg).toHaveAttribute('height', '48');
  });

  it('renders with default size', () => {
    const { container } = render(<AtPassportIcon />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '24');
  });
});

describe('AtPassportButton', () => {
  it('inherits label language from passport.lang and supports override/children', () => {
    const passport = new AtPassport({
      callbackUrl: 'https://app.example/callback',
      lang: 'ja',
    });

    const { getByRole, rerender } = render(<AtPassportButton passport={passport} />);
    expect(getByRole('button', { name: AtPassportUI.ja.title })).toBeInTheDocument();

    rerender(<AtPassportButton passport={passport} lang="en" variant="outline" />);
    expect(getByRole('button', { name: AtPassportUI.en.title })).toBeInTheDocument();

    rerender(<AtPassportButton passport={passport}>Continue</AtPassportButton>);
    expect(getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });

  it('calls passport.start and triggers onSelect when FedCM returns a handle', async () => {
    const passport = new AtPassport({
      callbackUrl: 'https://app.example/callback',
      fedcm: true,
    });
    const mockResult = {
      username: 'alice.bsky.social',
      did: 'did:plc:alice123',
      token: '{"v":1}',
    };
    const startSpy = vi.spyOn(passport, 'start').mockResolvedValueOnce(mockResult);
    const onSelect = vi.fn();

    const { getByRole } = render(
      <AtPassportButton
        passport={passport}
        fallbackUrl="/api/login"
        onSelect={onSelect}
      />,
    );

    fireEvent.click(getByRole('button'));
    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(mockResult);
    });
  });

  it('disables while pending and forwards errors to onError', async () => {
    const passport = new AtPassport({
      callbackUrl: 'https://app.example/callback',
      fedcm: true,
    });
    let rejectStart!: (reason?: unknown) => void;
    vi.spyOn(passport, 'start').mockImplementationOnce(
      () => new Promise((_resolve, reject) => { rejectStart = reject; }),
    );
    const onError = vi.fn();

    const { getByRole } = render(
      <AtPassportButton passport={passport} onError={onError} />,
    );
    const button = getByRole('button');

    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());

    const boom = new Error('boom');
    rejectStart(boom);
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(boom);
      expect(button).not.toBeDisabled();
    });
  });

  it('calls passport.autoStart once on mount when autoStart prop is set', () => {
    const passport = new AtPassport({
      callbackUrl: 'https://app.example/callback',
    });
    const autoStartSpy = vi.spyOn(passport, 'autoStart').mockReturnValueOnce(true);

    const { rerender } = render(
      <AtPassportButton passport={passport} autoStart customParams={{ returnTo: '/home' }} />,
    );
    expect(autoStartSpy).toHaveBeenCalledTimes(1);
    expect(autoStartSpy).toHaveBeenCalledWith({
      param: undefined,
      customParams: { returnTo: '/home' },
      fallbackUrl: undefined,
    });

    rerender(
      <AtPassportButton passport={passport} autoStart="via" fallbackUrl="/api/login" />,
    );
    expect(autoStartSpy).toHaveBeenCalledTimes(1);
  });

  it('forwards custom autoStart parameter name', () => {
    const passport = new AtPassport({
      callbackUrl: 'https://app.example/callback',
    });
    const autoStartSpy = vi.spyOn(passport, 'autoStart').mockReturnValueOnce(false);

    render(<AtPassportButton passport={passport} autoStart="via" fallbackUrl="/api/login" />);
    expect(autoStartSpy).toHaveBeenCalledWith({
      param: 'via',
      customParams: undefined,
      fallbackUrl: '/api/login',
    });
  });
});
