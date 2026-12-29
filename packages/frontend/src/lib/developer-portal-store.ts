'use client';

import { create } from 'zustand';
import { getStoredSession, listStoredSessions, type Session } from '@atcute/oauth-browser-client';
import type { AppBskyActorDefs } from '@atcute/bluesky';
import { resolveHandle } from '@/lib/actions';
import { getProfile } from '@/lib/atproto';
import { useProfileStore } from '@/lib/profile-store';
import type { NetAtpassportVerifyList } from '@/lexicons/index';

export interface DeveloperProfile {
  handle: string;
  did: string;
  displayName: string;
  avatar?: string;
  pdsUrl: string;
}

export type PortalAuthStatus = 'idle' | 'authenticated' | 'unauthenticated';
export type PortalDomainsStatus = 'idle' | 'loading' | 'loaded' | 'error';

export type RestoreSessionResult =
  | { status: 'authenticated'; session: Session; hasCachedDomains: boolean }
  | { status: 'unauthenticated' }
  | { status: 'expired' };

interface CachedPortalData {
  did: string;
  profile: DeveloperProfile | null;
  domains: NetAtpassportVerifyList.Domain[];
  domainsForDid: string | null;
  // Tolerate legacy cached field name
  domainsLoadedForDid?: string | null;
}

const PORTAL_CACHE_KEY = 'atpassport-developer-portal-cache';
const PROFILE_CACHE_KEY = 'atpassport-profile-cache';
const PROFILE_CACHE_TTL_MS = 1000 * 60 * 60 * 24;

function isResolvedProfile(
  profile: DeveloperProfile | null | undefined,
  did: string,
): profile is DeveloperProfile {
  return Boolean(profile && profile.did === did && profile.handle && profile.handle !== did);
}

function readCachedBskyProfile(did: string): AppBskyActorDefs.ProfileViewDetailed | null {
  const now = Date.now();
  const storeState = useProfileStore.getState();
  const inMemory = storeState.profiles[did];
  const inMemoryTs = storeState.timestamps[did];
  if (inMemory?.handle && (!inMemoryTs || now - inMemoryTs < PROFILE_CACHE_TTL_MS)) {
    return inMemory;
  }

  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      state?: {
        profiles?: Record<string, AppBskyActorDefs.ProfileViewDetailed>;
        timestamps?: Record<string, number>;
      };
    };
    const stored = parsed?.state?.profiles?.[did];
    const storedTs = parsed?.state?.timestamps?.[did];
    if (stored?.handle && (!storedTs || now - storedTs < PROFILE_CACHE_TTL_MS)) {
      return stored;
    }
  } catch {
    // Ignore malformed storage or access errors.
  }
  return null;
}

function readCachedPortalData(did: string): {
  did: string;
  profile: DeveloperProfile | null;
  domains: NetAtpassportVerifyList.Domain[];
  domainsForDid: string | null;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PORTAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPortalData>;
    if (!parsed || parsed.did !== did) return null;
    const cachedForDid = parsed.domainsForDid ?? parsed.domainsLoadedForDid ?? null;
    const hasDomains = cachedForDid === did && Array.isArray(parsed.domains);
    return {
      did,
      profile: isResolvedProfile(parsed.profile, did) ? parsed.profile : null,
      domains: hasDomains ? parsed.domains! : [],
      domainsForDid: hasDomains ? did : null,
    };
  } catch {
    return null;
  }
}

function writeCachedPortalData(state: {
  session: Session | null;
  profile: DeveloperProfile | null;
  domains: NetAtpassportVerifyList.Domain[];
  domainsForDid: string | null;
}): void {
  if (typeof window === 'undefined') return;
  const did = state.session?.info.sub;
  if (!did || did === 'did:plc:mock') return;
  try {
    const payload = {
      did,
      profile: isResolvedProfile(state.profile, did) ? state.profile : null,
      domains: state.domainsForDid === did ? state.domains : [],
      domainsForDid: state.domainsForDid === did ? did : null,
    };
    window.sessionStorage.setItem(PORTAL_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

function clearCachedPortalData(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PORTAL_CACHE_KEY);
  } catch {
    // Ignore storage access failures.
  }
}

type ProfileUpdater =
  | DeveloperProfile
  | null
  | ((prev: DeveloperProfile | null) => DeveloperProfile | null);

type DomainsUpdater =
  | NetAtpassportVerifyList.Domain[]
  | ((prev: NetAtpassportVerifyList.Domain[]) => NetAtpassportVerifyList.Domain[]);

interface DeveloperPortalState {
  authStatus: PortalAuthStatus;
  session: Session | null;
  profile: DeveloperProfile | null;
  domains: NetAtpassportVerifyList.Domain[];
  domainsForDid: string | null;
  domainsStatus: PortalDomainsStatus;
  setProfile: (profile: ProfileUpdater) => void;
  setDomains: (domains: DomainsUpdater, forDid?: string | null) => void;
  setDomainsStatus: (status: PortalDomainsStatus) => void;
  setMockSession: (
    session: Session,
    profile: DeveloperProfile,
    domains: NetAtpassportVerifyList.Domain[],
  ) => void;
  markUnauthenticated: () => void;
  clear: () => void;
}

const initialState = {
  authStatus: 'idle' as PortalAuthStatus,
  session: null as Session | null,
  profile: null as DeveloperProfile | null,
  domains: [] as NetAtpassportVerifyList.Domain[],
  domainsForDid: null as string | null,
  domainsStatus: 'idle' as PortalDomainsStatus,
};

export const useDeveloperPortalStore = create<DeveloperPortalState>((set) => ({
  ...initialState,
  setProfile: (profile) =>
    set((state) => {
      const nextProfile = typeof profile === 'function' ? profile(state.profile) : profile;
      const nextState = { ...state, profile: nextProfile };
      writeCachedPortalData(nextState);
      return { profile: nextProfile };
    }),
  setDomains: (domains, forDid) =>
    set((state) => {
      const nextDomains = typeof domains === 'function' ? domains(state.domains) : domains;
      const nextForDid = forDid !== undefined ? forDid : state.domainsForDid;
      const nextDomainsStatus: PortalDomainsStatus =
        forDid !== undefined && forDid !== null ? 'loaded' : state.domainsStatus;
      const nextState = {
        ...state,
        domains: nextDomains,
        domainsForDid: nextForDid,
        domainsStatus: nextDomainsStatus,
      };
      writeCachedPortalData(nextState);
      return {
        domains: nextDomains,
        ...(forDid !== undefined ? { domainsForDid: forDid } : {}),
        ...(forDid !== undefined && forDid !== null ? { domainsStatus: 'loaded' as const } : {}),
      };
    }),
  setDomainsStatus: (domainsStatus) => set({ domainsStatus }),
  setMockSession: (session, profile, domains) =>
    set({
      authStatus: 'authenticated',
      session,
      profile,
      domains,
      domainsForDid: session.info.sub,
      domainsStatus: 'loaded',
    }),
  markUnauthenticated: () => {
    clearCachedPortalData();
    set({
      authStatus: 'unauthenticated',
      session: null,
      profile: null,
      domains: [],
      domainsForDid: null,
      domainsStatus: 'idle',
    });
  },
  clear: () => {
    clearCachedPortalData();
    set({ ...initialState });
  },
}));

let inflightProfilePromise: Promise<void> | null = null;
let inflightProfileDid: string | null = null;

export function resetDeveloperPortalStore(): void {
  inflightProfilePromise = null;
  inflightProfileDid = null;
  clearCachedPortalData();
  useDeveloperPortalStore.setState({ ...initialState });
}

function fetchProfileInBackground(sub: string, pdsAud: string): void {
  if (inflightProfilePromise && inflightProfileDid === sub) {
    return;
  }

  inflightProfileDid = sub;
  inflightProfilePromise = (async () => {
    try {
      const bskyProfile = await getProfile(sub).catch(() => null);
      if (bskyProfile?.handle) {
        useProfileStore.setState((prev) => ({
          profiles: { ...prev.profiles, [sub]: bskyProfile },
          timestamps: { ...prev.timestamps, [sub]: Date.now() },
        }));

        if (useDeveloperPortalStore.getState().session?.info.sub === sub) {
          useDeveloperPortalStore.getState().setProfile((prev) => ({
            did: sub,
            handle: bskyProfile.handle,
            displayName: bskyProfile.displayName || bskyProfile.handle,
            avatar: bskyProfile.avatar,
            pdsUrl: (prev?.did === sub && prev.pdsUrl) || pdsAud,
          }));
        }
        return;
      }

      const identity = await resolveHandle(sub).catch(() => null);
      if (identity?.handle && useDeveloperPortalStore.getState().session?.info.sub === sub) {
        useDeveloperPortalStore.getState().setProfile({
          did: sub,
          handle: identity.handle,
          displayName: bskyProfile?.displayName || identity.handle,
          avatar: bskyProfile?.avatar,
          pdsUrl: identity.pdsUrl || pdsAud,
        });
      }
    } finally {
      if (inflightProfileDid === sub) {
        inflightProfilePromise = null;
        inflightProfileDid = null;
      }
    }
  })();
}

export function restoreDeveloperSession(options?: {
  sessionOverride?: Session;
  prepareDomainsLoading?: boolean;
}): RestoreSessionResult {
  if (typeof window === 'undefined') {
    return { status: 'unauthenticated' };
  }

  let existingSession: Session | undefined = options?.sessionOverride;
  if (!existingSession) {
    let storedDids: ReturnType<typeof listStoredSessions> = [];
    try {
      storedDids = listStoredSessions();
    } catch {
      return { status: 'unauthenticated' };
    }

    if (storedDids.length === 0) {
      useDeveloperPortalStore.getState().markUnauthenticated();
      return { status: 'unauthenticated' };
    }

    try {
      existingSession = getStoredSession(storedDids[0]);
    } catch (err) {
      console.warn('Failed to restore session:', err);
      return { status: 'expired' };
    }

    if (!existingSession) {
      return { status: 'expired' };
    }
  }

  const current = useDeveloperPortalStore.getState();
  const sub = existingSession.info.sub;
  if (
    !options?.sessionOverride &&
    current.authStatus === 'authenticated' &&
    current.session?.info.sub === sub
  ) {
    existingSession = current.session;
  }
  const pdsAud = (existingSession.info.aud as string) || '';
  const cached = readCachedPortalData(sub);

  let nextProfile: DeveloperProfile | null = null;
  if (isResolvedProfile(current.profile, sub)) {
    nextProfile = current.profile;
  } else if (isResolvedProfile(cached?.profile, sub)) {
    nextProfile = cached!.profile;
  } else {
    const bsky = readCachedBskyProfile(sub);
    if (bsky?.handle) {
      nextProfile = {
        did: sub,
        handle: bsky.handle,
        displayName: bsky.displayName || bsky.handle,
        avatar: bsky.avatar,
        pdsUrl: pdsAud,
      };
    }
  }

  const hasMemoryDomains = current.domainsForDid === sub;
  const hasCachedSessionDomains = cached?.domainsForDid === sub;
  const nextDomainsForDid = hasMemoryDomains || hasCachedSessionDomains ? sub : null;
  const nextDomains = hasMemoryDomains
    ? current.domains
    : hasCachedSessionDomains
      ? cached!.domains
      : current.domains.length === 0
        ? current.domains
        : [];

  let nextDomainsStatus: PortalDomainsStatus;
  if (nextDomainsForDid === sub) {
    nextDomainsStatus = 'loaded';
  } else if (options?.prepareDomainsLoading) {
    nextDomainsStatus = 'loading';
  } else if (current.session?.info.sub === sub && current.domainsStatus === 'loading') {
    nextDomainsStatus = 'loading';
  } else {
    nextDomainsStatus = 'idle';
  }

  const changed =
    current.authStatus !== 'authenticated' ||
    current.session !== existingSession ||
    current.profile !== nextProfile ||
    current.domains !== nextDomains ||
    current.domainsForDid !== nextDomainsForDid ||
    current.domainsStatus !== nextDomainsStatus;

  if (changed) {
    useDeveloperPortalStore.setState({
      authStatus: 'authenticated',
      session: existingSession,
      profile: nextProfile,
      domains: nextDomains,
      domainsForDid: nextDomainsForDid,
      domainsStatus: nextDomainsStatus,
    });
    writeCachedPortalData(useDeveloperPortalStore.getState());
  }

  if (!nextProfile) {
    fetchProfileInBackground(sub, pdsAud);
  }

  return {
    status: 'authenticated',
    session: existingSession,
    hasCachedDomains: nextDomainsForDid === sub,
  };
}

export function warmDeveloperSession(sessionOverride?: Session): Session | null {
  const result = restoreDeveloperSession(sessionOverride ? { sessionOverride } : undefined);
  return result.status === 'authenticated' ? result.session : null;
}
