// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { NextIntlClientProvider } from 'next-intl';
import DirectoryClient from '../DirectoryClient';
import enMessages from '../../../../../messages/en.json';
import type { VerifiedDomain } from '@/lib/security';

const launchPostMessageMock = vi.fn().mockResolvedValue({ ok: true });
const submitPostFormMock = vi.fn();

vi.mock('@/lib/boarding-launcher', () => ({
  launchPostMessageBoarding: (...args: unknown[]) => launchPostMessageMock(...args),
  submitPostBoardingForm: (...args: unknown[]) => submitPostFormMock(...args),
}));

vi.mock('@/lib/profile-store', () => ({
  useProfileStore: (selector: (s: { profiles: Record<string, unknown>; fetchProfiles: () => Promise<void> }) => unknown) =>
    selector({
      profiles: {},
      fetchProfiles: vi.fn().mockResolvedValue(undefined),
    }),
}));

const sampleDomains: VerifiedDomain[] = [
  {
    domain: 'alpha.example',
    verifiedByDid: 'did:plc:alpha',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
    appName: 'Alpha App',
    appUrl: 'https://alpha.example/home',
    description: 'Microblog client',
    category: 'social',
    boardingUrl: 'https://alpha.example/callback',
    boardingMode: 'postmessage',
  },
  {
    domain: 'beta.example',
    verifiedByDid: 'did:plc:beta',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
    appName: 'Beta Tool',
    description: 'Developer helper',
    category: 'tools',
    boardingUrl: 'https://beta.example/post-cb',
    boardingMode: 'post',
  },
  {
    domain: 'legacy.example',
    verifiedByDid: 'did:plc:legacy',
    verifiedAt: '2026-12-01T00:00:00.000Z',
    method: 'oauth',
    status: 'approved',
    isPublic: 'true',
  },
];

function renderDirectory(initialHandles: { did: string; handle: string }[] = []) {
  return render(
    <MantineProvider>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DirectoryClient
          locale="en"
          initialDomains={sampleDomains}
          initialHandles={initialHandles}
        />
      </NextIntlClientProvider>
    </MantineProvider>,
  );
}

describe('DirectoryClient', () => {
  it('hides boarding buttons for 0-handle users and preserves fallback link for legacy domains', () => {
    renderDirectory([]);

    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.getByText('alpha.example')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Launch with/i })).toBeNull();

    const openLinks = screen.getAllByRole('link', { name: enMessages.Directory.open_app });
    expect(openLinks[0]).toHaveAttribute('href', 'https://alpha.example/home');
    expect(openLinks[2]).toHaveAttribute('href', 'https://legacy.example');
  });

  it('shows a single top selector for multi-handle users and launches both postmessage and post modes', () => {
    renderDirectory([
      { did: 'did:plc:one', handle: 'alice.bsky.social' },
      { did: 'did:plc:two', handle: 'bob.bsky.social' },
    ]);

    expect(screen.getByText(enMessages.Directory.boarding_handle_label)).toBeInTheDocument();

    // legacy.example has no boardingUrl so only 2 boarding buttons appear
    const launchButtons = screen.getAllByRole('button', { name: /Launch with @alice\.bsky\.social/i });
    expect(launchButtons).toHaveLength(2);

    fireEvent.click(launchButtons[0]);
    expect(launchPostMessageMock).toHaveBeenCalledWith({
      domain: 'alpha.example',
      did: 'did:plc:one',
      boardingUrl: 'https://alpha.example/callback',
    });

    fireEvent.click(launchButtons[1]);
    expect(submitPostFormMock).toHaveBeenCalledWith({
      domain: 'beta.example',
      did: 'did:plc:one',
    });
  });

  it('filters cards by search query', () => {
    renderDirectory([]);
    const search = screen.getByLabelText(enMessages.Directory.search_placeholder);
    fireEvent.change(search, { target: { value: 'microblog' } });

    expect(screen.getByText('Alpha App')).toBeInTheDocument();
    expect(screen.queryByText('Beta Tool')).toBeNull();
  });
});
