// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getStoredSession, listStoredSessions, type Session } from '@atcute/oauth-browser-client';
import { resolveHandle } from '@/lib/actions';
import { getProfile } from '@/lib/atproto';
import { useProfileStore } from '@/lib/profile-store';
import {
  resetDeveloperPortalStore,
  restoreDeveloperSession,
  useDeveloperPortalStore,
  warmDeveloperSession,
} from '../developer-portal-store';

vi.mock('@atcute/oauth-browser-client', () => ({
  listStoredSessions: vi.fn(() => []),
  getStoredSession: vi.fn(),
}));

vi.mock('@/lib/actions', () => ({
  resolveHandle: vi.fn(),
}));

vi.mock('@/lib/atproto', () => ({
  getProfile: vi.fn(),
}));

function makeSession(sub: string, aud = 'https://pds.example'): Session {
  return {
    info: { sub, aud },
  } as unknown as Session;
}

describe('developer-portal-store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetDeveloperPortalStore();
    useProfileStore.getState().clear();
    vi.mocked(listStoredSessions).mockReturnValue([]);
    vi.mocked(getStoredSession).mockReturnValue(undefined);
  });

  it('marks store unauthenticated when no stored sessions exist', () => {
    const result = warmDeveloperSession();
    expect(result).toBeNull();
    const state = useDeveloperPortalStore.getState();
    expect(state.authStatus).toBe('unauthenticated');
    expect(state.session).toBeNull();
    expect(getProfile).not.toHaveBeenCalled();
    expect(resolveHandle).not.toHaveBeenCalled();
  });

  it('returns expired when listStoredSessions has a DID but getStoredSession returns undefined', () => {
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:expired']);
    vi.mocked(getStoredSession).mockReturnValue(undefined);

    expect(restoreDeveloperSession()).toEqual({ status: 'expired' });
  });

  it('restores session synchronously, populates handle/avatar from getProfile, saves to useProfileStore, and deduplicates calls', async () => {
    const session = makeSession('did:plc:alice');
    let finishProfile!: (value: { did: string; handle: string; displayName: string; avatar: string }) => void;
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    vi.mocked(getProfile).mockImplementation(
      () => new Promise((resolve) => { finishProfile = resolve as any; }),
    );

    const r1 = warmDeveloperSession();
    const r2 = warmDeveloperSession();
    expect(r1).toBe(session);
    expect(r2).toBe(session);
    expect(useDeveloperPortalStore.getState().session).toBe(session);
    expect(useDeveloperPortalStore.getState().authStatus).toBe('authenticated');
    expect(getProfile).toHaveBeenCalledTimes(1);
    expect(resolveHandle).not.toHaveBeenCalled();

    finishProfile({
      did: 'did:plc:alice',
      handle: 'alice.example',
      displayName: 'Alice Display',
      avatar: 'https://cdn.bsky.app/alice.jpg',
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(useDeveloperPortalStore.getState().profile).toEqual({
      did: 'did:plc:alice',
      handle: 'alice.example',
      displayName: 'Alice Display',
      avatar: 'https://cdn.bsky.app/alice.jpg',
      pdsUrl: 'https://pds.example',
    });
    expect(useProfileStore.getState().profiles['did:plc:alice']?.handle).toBe('alice.example');
    expect(resolveHandle).not.toHaveBeenCalled();

    // Simulate direct visit / new tab: clear Zustand and sessionStorage, keep localStorage profile cache
    useDeveloperPortalStore.setState({
      authStatus: 'idle',
      session: null,
      profile: null,
      domains: [],
      domainsForDid: null,
      domainsStatus: 'idle',
    });
    window.sessionStorage.clear();

    const restored = restoreDeveloperSession({ prepareDomainsLoading: true });
    expect(restored).toEqual({
      status: 'authenticated',
      session,
      hasCachedDomains: false,
    });
    expect(useDeveloperPortalStore.getState().profile?.handle).toBe('alice.example');
    expect(useDeveloperPortalStore.getState().domainsStatus).toBe('loading');
    expect(getProfile).toHaveBeenCalledTimes(1);
  });

  it('persists sessionStorage when profile is hydrated from useProfileStore', () => {
    const session = makeSession('did:plc:alice', 'https://tngl.sh');
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    useProfileStore.setState({
      profiles: {
        'did:plc:alice': {
          did: 'did:plc:alice',
          handle: 'atpassport.net',
          displayName: '@passport',
          avatar: 'https://cdn.bsky.app/passport.jpg',
        } as any,
      },
      timestamps: { 'did:plc:alice': Date.now() },
    });

    const result = warmDeveloperSession();
    expect(result).toBe(session);
    const raw = window.sessionStorage.getItem('atpassport-developer-portal-cache');
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.did).toBe('did:plc:alice');
    expect(parsed.profile).toEqual({
      did: 'did:plc:alice',
      handle: 'atpassport.net',
      displayName: '@passport',
      avatar: 'https://cdn.bsky.app/passport.jpg',
      pdsUrl: 'https://tngl.sh',
    });
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('falls back to resolveHandle when getProfile returns no handle', async () => {
    const session = makeSession('did:plc:nonbsky');
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:nonbsky']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    vi.mocked(getProfile).mockResolvedValue(null);
    vi.mocked(resolveHandle).mockResolvedValue({
      did: 'did:plc:nonbsky',
      handle: 'nonbsky.example',
      pdsUrl: 'https://custom-pds.example',
    });

    warmDeveloperSession();
    await vi.waitFor(() => {
      expect(useDeveloperPortalStore.getState().profile).toEqual({
        did: 'did:plc:nonbsky',
        handle: 'nonbsky.example',
        displayName: 'nonbsky.example',
        avatar: undefined,
        pdsUrl: 'https://custom-pds.example',
      });
    });
    expect(resolveHandle).toHaveBeenCalledWith('did:plc:nonbsky');
  });

  it('does not poison sessionStorage when both getProfile and resolveHandle fail, allowing retry', async () => {
    const session = makeSession('did:plc:flaky');
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:flaky']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    vi.mocked(getProfile).mockResolvedValueOnce(null);
    vi.mocked(resolveHandle).mockResolvedValueOnce({ did: null, handle: null, pdsUrl: null });

    warmDeveloperSession();
    await vi.waitFor(() => {
      expect(resolveHandle).toHaveBeenCalledTimes(1);
    });
    expect(useDeveloperPortalStore.getState().profile).toBeNull();
    const cached = JSON.parse(window.sessionStorage.getItem('atpassport-developer-portal-cache') || '{}');
    expect(cached.profile).toBeNull();

    // Retry on next restore succeeds
    vi.mocked(getProfile).mockResolvedValueOnce({
      did: 'did:plc:flaky',
      handle: 'flaky.example',
      displayName: 'Flaky Recovered',
    } as any);

    restoreDeveloperSession();
    await vi.waitFor(() => {
      expect(useDeveloperPortalStore.getState().profile?.handle).toBe('flaky.example');
    });
    expect(getProfile).toHaveBeenCalledTimes(2);
  });

  it('ignores late profile update after resetDeveloperPortalStore()', async () => {
    const session = makeSession('did:plc:alice');
    let finishProfile!: (value: { did: string; handle: string; displayName: string; avatar: string }) => void;
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice']);
    vi.mocked(getStoredSession).mockReturnValue(session);
    vi.mocked(getProfile).mockImplementation(
      () => new Promise((resolve) => { finishProfile = resolve as any; }),
    );

    warmDeveloperSession();
    resetDeveloperPortalStore();
    finishProfile({
      did: 'did:plc:alice',
      handle: 'late.example',
      displayName: 'Late Alice',
      avatar: 'https://cdn.bsky.app/late.jpg',
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(useDeveloperPortalStore.getState().session).toBeNull();
    expect(useDeveloperPortalStore.getState().profile).toBeNull();
  });

  it('returns expired when getStoredSession throws without crashing', () => {
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:broken']);
    vi.mocked(getStoredSession).mockImplementation(() => {
      throw new Error('corrupt session');
    });

    expect(restoreDeveloperSession()).toEqual({ status: 'expired' });
    expect(warmDeveloperSession()).toBeNull();
    expect(useDeveloperPortalStore.getState().session).toBeNull();
  });

  it('persists non-sensitive profile and domains in sessionStorage across simulated reloads', () => {
    const session = makeSession('did:plc:alice');
    vi.mocked(listStoredSessions).mockReturnValue(['did:plc:alice']);
    vi.mocked(getStoredSession).mockReturnValue(session);

    restoreDeveloperSession();
    const store = useDeveloperPortalStore.getState();
    store.setProfile({
      did: 'did:plc:alice',
      handle: 'alice.example',
      displayName: 'Alice',
      pdsUrl: 'https://pds.example',
    });
    store.setDomains(
      [
        {
          domain: 'alice.example',
          status: 'approved',
          verifiedAt: '2026-12-01T00:00:00Z',
          isPublic: true,
          method: 'oauth',
        } as any,
      ],
      'did:plc:alice',
    );

    // Simulate a full-document navigation: clear in-memory Zustand state only
    useDeveloperPortalStore.setState({
      authStatus: 'idle',
      session: null,
      profile: null,
      domains: [],
      domainsForDid: null,
      domainsStatus: 'idle',
    });

    const restored = restoreDeveloperSession({ prepareDomainsLoading: true });
    expect(restored).toEqual({
      status: 'authenticated',
      session,
      hasCachedDomains: true,
    });
    expect(useDeveloperPortalStore.getState().profile?.handle).toBe('alice.example');
    expect(useDeveloperPortalStore.getState().domains).toHaveLength(1);
    expect(useDeveloperPortalStore.getState().domainsStatus).toBe('loaded');
    expect(window.sessionStorage.getItem('atpassport-developer-portal-cache')).not.toContain('token');

    // Full reset clears sessionStorage too
    resetDeveloperPortalStore();
    expect(window.sessionStorage.getItem('atpassport-developer-portal-cache')).toBeNull();
  });
});
