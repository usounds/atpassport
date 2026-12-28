// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/utils';
import DirectoryClient from '../DirectoryClient';
import { useProfileStore } from '@/lib/profile-store';

vi.mock('@/lib/profile-store', () => ({
  useProfileStore: vi.fn(),
}));

describe('DirectoryClient', () => {
  const fetchProfiles = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty message when no domains exist', () => {
    vi.mocked(useProfileStore).mockImplementation((selector: any) =>
      selector({ profiles: {}, fetchProfiles }),
    );

    render(
      <DirectoryClient
        initialDomains={[]}
        translations={{ no_domains: 'No verified domains yet.', verified_by: 'Verified by' }}
      />,
    );

    expect(screen.getByText('No verified domains yet.')).toBeInTheDocument();
    expect(fetchProfiles).not.toHaveBeenCalled();
  });

  it('renders verified domain cards with profile handles and DID fallback', () => {
    vi.mocked(useProfileStore).mockImplementation((selector: any) =>
      selector({
        profiles: {
          'did:plc:one': { handle: 'alice.bsky.social', avatar: 'https://cdn.example/a.png' },
        },
        fetchProfiles,
      }),
    );

    render(
      <DirectoryClient
        initialDomains={[
          { domain: 'app1.example', verifiedByDid: 'did:plc:one', isPublic: 'true', verifiedAt: '2026-01-01', status: 'approved', method: 'oauth' },
          { domain: 'app2.example', verifiedByDid: 'did:plc:two', isPublic: 'true', verifiedAt: '2026-01-02', status: 'approved', method: 'file' },
        ]}
        translations={{ no_domains: 'No verified domains yet.', verified_by: 'Verified by' }}
      />,
    );

    expect(fetchProfiles).toHaveBeenCalledWith(['did:plc:one', 'did:plc:two']);
    expect(screen.getByText('app1.example')).toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('app2.example')).toBeInTheDocument();
    expect(screen.getByText('did:plc:two')).toBeInTheDocument();
  });
});
