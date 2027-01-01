'use client';

import { PortalLoading } from './PortalLoading';
import { PortalAuthStatus } from './PortalAuthStatus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { IconLogin, IconLogout, IconShieldCheck, IconArrowLeft, IconLoader2 } from '@tabler/icons-react';
import { portalAccountBar, portalDetailHeader } from './portal-layout';
import { useState, useEffect, useLayoutEffect, useCallback, useId, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { initOAuth } from '@/lib/oauth';
import { createAuthorizationUrl, listStoredSessions, deleteStoredSession, OAuthUserAgent, Session } from '@atcute/oauth-browser-client';
import { DomainList, type DomainSettingsPatch, type OAuthMetadataFetchResult } from './DomainList';
import { isExternalAppInfoSource, type AppInfoSource } from '@/lib/app-info-source';
import {
  restoreDeveloperSession,
  useDeveloperPortalStore,
  type RestoreSessionResult,
} from '@/lib/developer-portal-store';
import { VerifyDomainStepper } from './VerifyDomainStepper';
import { toast } from 'sonner';
import { AtPassport, setAtpstateCookie } from '@atpassport/client/core';
import { AtPassportIcon } from '@atpassport/client/ui';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';
import { Client } from '@atcute/client';
import { isActorIdentifier } from '@atcute/lexicons/syntax';
import { NetAtpassportVerifyList, NetAtpassportVerifySubmit, NetAtpassportVerifyWithdraw, NetAtpassportVerifyUpdate } from '@/lexicons/index';

function isSessionExpiredError(err: unknown): boolean {
  if (!err) return false;
  const error = err as { status?: number; name?: string; message?: string; error?: string; kind?: string };
  return (
    error.status === 401 ||
    error.name === 'TokenRefreshError' ||
    (error.name === 'OAuthResponseError' && error.status === 400 && error.error === 'invalid_grant') ||
    (typeof error.message === 'string' && (
      error.message.includes('expired') ||
      error.message.includes('session was revoked') ||
      error.message.includes('invalid_grant') ||
      error.message.includes('TokenRefreshError')
    )) ||
    error.error === 'invalid_grant' ||
    error.kind === 'invalid_grant'
  );
}

function stripLoginInitiationParams(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('iss') && !url.searchParams.has('login_hint')) return;
  url.searchParams.delete('iss');
  url.searchParams.delete('login_hint');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

type PendingFocusTarget =
  | 'manualInput'
  | 'manualToggle'
  | 'passportLogin'
  | 'manualLogin'
  | 'logout';

export function DeveloperPortal({ 
  locale, categories = []
}: { 
  locale: string;
  categories?: string[];
}) {
  const t = useTranslations('Developers');
  const authStatus = useDeveloperPortalStore((state) => state.authStatus);
  const session = useDeveloperPortalStore((state) => state.session);
  const profile = useDeveloperPortalStore((state) => state.profile);
  const domains = useDeveloperPortalStore((state) => state.domains);
  const domainsStatus = useDeveloperPortalStore((state) => state.domainsStatus);
  const setDomains = useDeveloperPortalStore((state) => state.setDomains);
  const setDomainsStatus = useDeveloperPortalStore((state) => state.setDomainsStatus);
  const setMockSession = useDeveloperPortalStore((state) => state.setMockSession);
  const markUnauthenticated = useDeveloperPortalStore((state) => state.markUnauthenticated);
  const [authenticating, setAuthenticating] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [handleInput, setHandleInput] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [selectedDomainName, setSelectedDomainName] = useState<string | null>(null);
  const [showManualInput, setShowManualInput] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const handleInputId = useId();
  const handleInputRef = useRef<HTMLInputElement>(null);
  const passportLoginButtonRef = useRef<HTMLButtonElement>(null);
  const manualToggleButtonRef = useRef<HTMLButtonElement>(null);
  const manualLoginButtonRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<PendingFocusTarget | null>(null);
  const listLoading = domainsStatus === 'loading' || (Boolean(session) && domainsStatus === 'idle');

  const requestFocus = useCallback((target: PendingFocusTarget) => {
    pendingFocusRef.current = target;
    setFocusRequest((count) => count + 1);
  }, []);

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    if (session || authStatus === 'idle' || authenticating) return;

    if (target === 'manualInput') {
      if (!showManualInput) return;
      pendingFocusRef.current = null;
      handleInputRef.current?.focus({ preventScroll: true });
    } else if (target === 'manualToggle') {
      if (showManualInput) return;
      pendingFocusRef.current = null;
      manualToggleButtonRef.current?.focus({ preventScroll: true });
    } else if (target === 'passportLogin') {
      if (showManualInput || actionLoading) return;
      pendingFocusRef.current = null;
      passportLoginButtonRef.current?.focus({ preventScroll: true });
    } else if (target === 'manualLogin') {
      if (!showManualInput) return;
      pendingFocusRef.current = null;
      manualLoginButtonRef.current?.focus({ preventScroll: true });
    } else if (target === 'logout') {
      pendingFocusRef.current = null;
      if (showManualInput) {
        handleInputRef.current?.focus({ preventScroll: true });
      } else {
        passportLoginButtonRef.current?.focus({ preventScroll: true });
      }
    }
  }, [session, authStatus, authenticating, actionLoading, showManualInput, focusRequest]);

  // Proxy client setup
  const getProxyClient = useCallback((s?: Session) => {
    const activeSession = s || session;
    if (!activeSession) return null;
    
    // For E2E Mock, we don't need a real agent that might crash
    if (activeSession.info.sub === 'did:plc:mock') {
      return new Client({
        handler: async (pathname: string, init?: RequestInit) => {
           // This will be intercepted by Playwright route mocks
           return await fetch(pathname, init);
        },
        proxy: 'did:plc:mock#mock-verify',
      });
    }

    const agent = new OAuthUserAgent(activeSession);
    return new Client({
      handler: agent,
      proxy: `did:web:${window.location.host}#atpassport_appview`,
    });
  }, [session]);

  const handleLogout = useCallback(async () => {
    if (session) {
      await deleteStoredSession(session.info.sub);
    }
    try {
      const stored = listStoredSessions();
      for (const sub of stored) {
        await deleteStoredSession(sub);
      }
    } catch (err) {
      console.warn('Failed to delete stored sessions:', err);
    }
    if (session) {
      requestFocus('logout');
    }
    markUnauthenticated();
    setSelectedDomainName(null);
    setIsAdding(false);
  }, [session, markUnauthenticated, requestFocus]);

  const fetchData = useCallback(async (s: Session, options: { silentList?: boolean } = {}) => {
    const silentList = options.silentList ?? false;
    const proxyClient = getProxyClient(s);
    if (!proxyClient) return;

    if (!silentList) {
      setDomainsStatus('loading');
    }
    try {
      const res = await proxyClient.get('net.atpassport.verify.list', { params: {} });
      const data = res?.data as NetAtpassportVerifyList.Output | undefined;
      if (data?.domains) {
        setDomains(data.domains, s.info.sub);
        const stale = data.domains.filter(item => item.externalAppInfoStale);
        const revalidate = async () => {
          for (let item = stale.shift(); item; item = stale.shift()) {
            const original = item;
            try {
              const refreshed = await proxyClient.get('net.atpassport.verify.list', {
                params: { refreshDomain: original.domain },
              });
              const updated = 'domains' in refreshed.data ? refreshed.data.domains[0] : undefined;
              if (updated?.domain === original.domain) {
                setDomains(current => current.map(d => d === original ? updated : d));
              }
            } catch {
              // Keep the cached entry until the next list request.
            }
          }
        };
        for (let i = 0, count = Math.min(3, stale.length); i < count; i++) void revalidate();
      } else {
        setDomainsStatus('loaded');
      }
    } catch (err: unknown) {
      // セッション切れのチェック
      if (isSessionExpiredError(err)) {
        console.warn('Session expired or unauthorized, logging out...');
        await handleLogout();
        toast.error(t('error_title'), { description: t('session_expired'), duration: 5000 });
        return;
      }

      setDomainsStatus('error');
      toast.error(t('error_title'), { description: t('list_failed'), duration: 5000 });
    }
  }, [getProxyClient, handleLogout, t, setDomains, setDomainsStatus]);

  const handleLogin = useCallback(async (handleOverride?: string) => {
    const handle = handleOverride || handleInput;
    if (!handle) return;

    if (!isActorIdentifier(handle)) {
      toast.error(t('error_title'), { description: t('invalid_handle_format'), duration: 5000 });
      return;
    }

    setAuthenticating(true);

    try {
      const scope = 'atproto include:net.atpassport.permissionSet';
      const authUrl = await createAuthorizationUrl({
        target: { 
          type: 'account', 
          identifier: handle
        },
        scope: scope,
        prompt: 'consent'
      });
      window.location.assign(authUrl);
    } catch (error: unknown) {
      console.error('OAuth start failed:', error);
      setAuthenticating(false);
      requestFocus(showManualInput ? 'manualLogin' : 'passportLogin');
      
      const isFetchError = error instanceof Error && 
        (error.message.includes('fetch') || error.message.includes('NetworkError') || error.message.includes('DID'));
      
      toast.error(t('error_title'), {
        description: isFetchError ? `${t('login_failed')} (${t('check_cors_hint')})` : t('login_failed'),
        duration: 5000,
      });
    }
  }, [handleInput, showManualInput, requestFocus, t]);

  const handleMockLogin = useCallback(() => {
    // Simulate a successful login with mock data
    const mockSession: Session = {
      info: {
        sub: 'did:plc:mock',
        aud: 'http://localhost:3001',
      },
      // Minimal required structure for OAuthUserAgent if it's ever instantiated
      token: {
        access_token: 'mock',
        token_type: 'Bearer',
        expires_at: Date.now() + 3600000,
      },
    } as unknown as Session;

    setMockSession(
      mockSession,
      {
        handle: 'test.bsky.social',
        did: 'did:plc:mock',
        displayName: 'Test User',
        avatar: '/icon128.svg',
        pdsUrl: 'http://localhost:3001',
      },
      [
        {
          domain: 'test.bsky.social',
          status: 'verified',
          verifiedAt: new Date().toISOString(),
          isPublic: true,
          method: 'oauth',
        } as NetAtpassportVerifyList.Domain,
      ],
    );

    setActionLoading(false);
    setSelectedDomainName('test.bsky.social');
    setIsAdding(false);
  }, [setMockSession]);

  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    fetchDataRef.current = fetchData;
  }, [fetchData]);

  const handleLogoutRef = useRef(handleLogout);
  useEffect(() => {
    handleLogoutRef.current = handleLogout;
  }, [handleLogout]);

  const startInitiatedRef = useRef(false);
  const initialRestoreRef = useRef<RestoreSessionResult | null>(null);

  useIsomorphicLayoutEffect(() => {
    const callbackUri = `${window.location.origin}/${locale}/developers/verify/callback`;
    initOAuth(callbackUri);
    initialRestoreRef.current = restoreDeveloperSession({ prepareDomainsLoading: true });
  }, [locale]);

  useEffect(() => {
    const syncPortal = async () => {
      try {
        const result = initialRestoreRef.current ?? restoreDeveloperSession({ prepareDomainsLoading: true });
        initialRestoreRef.current = null;
        if (result.status === 'authenticated') {
          stripLoginInitiationParams();
          await fetchDataRef.current(result.session, {
            silentList: result.hasCachedDomains,
          });
          return;
        }

        if (result.status === 'expired') {
          await handleLogoutRef.current();
          toast.error(t('error_title'), { description: t('session_expired'), duration: 5000 });
          return;
        }

        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.has('iss') || currentUrl.searchParams.has('login_hint')) {
          let redirecting = false;
          if (!startInitiatedRef.current) {
            startInitiatedRef.current = true;
            try {
              const atp = new AtPassport({
                callbackUrl: `${window.location.origin}${window.location.pathname}`,
                baseUrl: window.location.origin,
                lang: locale as 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es',
                cookie: atpstateCookieOptions(window.location.protocol),
              });
              if (atp.startIfRequested({ fallbackUrl: `/${locale}/developers/verify/atpassport/callback` })) {
                redirecting = true;
                setAuthenticating(true);
                return;
              }
            } catch (err) {
              console.warn('Invalid login initiation parameters:', err);
            }
          }
          if (!redirecting) {
            stripLoginInitiationParams();
          }
        }
      } catch (err) {
        console.error('syncPortal error:', err);
      }
    };

    void syncPortal();
  }, [locale, t]);



  useEffect(() => {
    // Reset action loading when switching views to prevent spinners from sticking
    setTimeout(() => setActionLoading(false), 0);
  }, [isAdding]);
  const handlePassportLogin = useCallback(async () => {
    setActionLoading(true);
    const atp = new AtPassport({
      callbackUrl: window.location.origin + `/${locale}/developers/verify/atpassport/callback`,
      baseUrl: window.location.origin,
      lang: locale as 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es',
      fedcm: true,
    });

    let redirecting = false;
    const redirectToPassport = async () => {
      redirecting = true;
      const { url, atpstate } = atp.generateAuthUrl();
      setAtpstateCookie(atpstate, atpstateCookieOptions(window.location.protocol));
      window.location.assign(url);
      return null;
    };

    let attemptedLogin = false;
    try {
      const result = await atp.requestHandleAssist({
        fallback: redirectToPassport,
        onError: (error) => console.debug('[Developer Portal] FedCM login ended:', error),
      });

      if (result) {
        attemptedLogin = true;
        await handleLogin(result.username);
      }
    } finally {
      if (!redirecting) {
        setActionLoading(false);
        if (!attemptedLogin) {
          requestFocus('passportLogin');
        }
      }
    }
  }, [handleLogin, locale, requestFocus]);

  const handleVerifyOAuth = useCallback(async (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, manualInfo?: { appName?: string; description?: string }) => {
    if (!session) return;
    setActionLoading(true);
    const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) {
        toast.error(t('error_title'), { id, description: 'Client setup failed', duration: 5000, dismissible: true, closeButton: true });
        return;
      }

      if (!profile?.handle) {
        toast.error(t('error_title'), { id, description: t('invalid_domain_format'), duration: 5000, dismissible: true, closeButton: true });
        return;
      }

      const input: NetAtpassportVerifySubmit.Input = { 
        domain,
        method: 'oauth',
        isPublic,
        appInfoSources,
        ...manualInfo,
        ...(boardingUrl ? { boardingUrl } : {}),
      };
      const { data } = await proxyClient.post('net.atpassport.verify.submit', { input }) as { data: NetAtpassportVerifySubmit.Output };
      
      if (!data.success) {
        throw { kind: data.error, message: data.error };
      }

      await fetchData(session, { silentList: true });
      toast.success(t('success_title'), { id, description: t('success_message', { domain }), duration: 4000, dismissible: true, closeButton: true });
      setSelectedDomainName(domain);
      setIsAdding(false);
    } catch (error: unknown) {
      console.error('[Verify Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        toast.error(t('error_title'), { id, description: t('session_expired'), duration: 5000, dismissible: true, closeButton: true });
        return;
      }
      const err = error as { message?: string; kind?: string; error?: string };
      
      // Extract error key - handle both XRPCError and our custom error throw above
      let errorKey = err?.kind || err?.error;
      
      // Handle qualified error names like 'net.atpassport.verify.submit#unreachable_url'
      if (errorKey?.includes('#')) {
        errorKey = errorKey.split('#')[1];
      }

      let displayMessage = (err?.message !== 'Invalid Request' && err?.message && err.message !== errorKey) 
        ? err.message 
        : t('failed');

      if (errorKey) {
        try {
          const label = appInfoSources.includes('tokimeki') ? t('source_tokimeki') : 'at-store';
          const translated = (errorKey === 'app_info_not_found' || errorKey === 'app_info_lookup_failed')
            ? t(errorKey as 'app_info_not_found' | 'app_info_lookup_failed', { source: label })
            : t(errorKey as Parameters<typeof t>[0]);
          if (translated && translated !== errorKey) {
            displayMessage = translated;
          } else {
            // Fallback for specific keys if t() returns the key itself
            if (errorKey === 'verification_mismatch') displayMessage = t('verification_mismatch');
            else if (errorKey === 'unreachable_url') displayMessage = t('unreachable_url');
            else if (errorKey === 'connection_failed') displayMessage = t('connection_failed');
          }
        } catch {
          // Final fallbacks
          if (errorKey === 'verification_mismatch') displayMessage = t('verification_mismatch');
          else if (errorKey === 'unreachable_url') displayMessage = t('unreachable_url');
          else if (errorKey === 'connection_failed') displayMessage = t('connection_failed');
          else if (errorKey.includes('_')) displayMessage = errorKey; // Show key if it looks like one
        }
      }
      
      toast.error(t('error_title'), { id, description: displayMessage, duration: 5000, dismissible: true, closeButton: true });
    } finally {
      setActionLoading(false);
    }
  }, [session, profile, getProxyClient, fetchData, handleLogout, t]);

  const handleVerifyFile = useCallback(async (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, method: 'file' | 'dns' = 'file', manualInfo?: { appName?: string; description?: string }) => {
    if (!session) return;
    setActionLoading(true);
    const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) {
        toast.error(t('error_title'), { id, description: 'Client setup failed', duration: 5000, dismissible: true, closeButton: true });
        return;
      }

      // Simplified regex for local testing
      const domainRegex = /^([a-zA-Z0-9.-]+)(:[0-9]+)?$/;
      if (!domainRegex.test(domain.trim().toLowerCase())) {
        toast.error(t('error_title'), { id, description: `${t('invalid_domain_format')} (client)`, duration: 5000, dismissible: true, closeButton: true });
        return;
      }

      const input: NetAtpassportVerifySubmit.Input = { domain, method, isPublic, appInfoSources, ...manualInfo, ...(boardingUrl ? { boardingUrl } : {}) };
      const { data } = await proxyClient.post('net.atpassport.verify.submit', { input }) as { data: NetAtpassportVerifySubmit.Output };
      
      if (!data.success) {
        throw { kind: data.error, message: data.error };
      }

      await fetchData(session, { silentList: true });
      toast.success(t('success_title'), { id, description: t('success_message', { domain }), duration: 4000, dismissible: true, closeButton: true });
      setSelectedDomainName(domain.trim().toLowerCase());
      setIsAdding(false);
    } catch (error: unknown) {
      console.error('[Verify File] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        toast.error(t('error_title'), { id, description: t('session_expired'), duration: 5000, dismissible: true, closeButton: true });
        return;
      }
      const err = error as { message?: string; kind?: string; error?: string };
      
      let errorKey = err?.kind || err?.error;
      if (errorKey?.includes('#')) {
        errorKey = errorKey.split('#')[1];
      }

      let displayMessage = (err?.message !== 'Invalid Request' && err?.message && err.message !== errorKey) 
        ? err.message 
        : t('failed');

      if (errorKey) {
        try {
          const label = appInfoSources.includes('tokimeki') ? t('source_tokimeki') : 'at-store';
          const translated = (errorKey === 'app_info_not_found' || errorKey === 'app_info_lookup_failed')
            ? t(errorKey as 'app_info_not_found' | 'app_info_lookup_failed', { source: label })
            : t(errorKey as Parameters<typeof t>[0]);
          if (translated && translated !== errorKey) {
            displayMessage = translated;
          } else {
            if (errorKey === 'verification_mismatch') displayMessage = t('verification_mismatch');
            else if (errorKey === 'unreachable_url') displayMessage = t('unreachable_url');
            else if (errorKey === 'connection_failed') displayMessage = t('connection_failed');
          }
        } catch {
          if (errorKey === 'verification_mismatch') displayMessage = t('verification_mismatch');
          else if (errorKey === 'unreachable_url') displayMessage = t('unreachable_url');
          else if (errorKey === 'connection_failed') displayMessage = t('connection_failed');
          else if (errorKey.includes('_')) displayMessage = errorKey;
        }
      }
      
      toast.error(t('error_title'), { id, description: displayMessage, duration: 5000, dismissible: true, closeButton: true });
    } finally {
      setActionLoading(false);
    }
  }, [session, getProxyClient, fetchData, handleLogout, t]);

  const handleWithdraw = async (domain: string) => {
    if (!session) return;
    setActionLoading(true);
    const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) throw new Error('Client setup failed');

      const input: NetAtpassportVerifyWithdraw.Input = { domain };
      await proxyClient.post('net.atpassport.verify.withdraw', { input });
      await fetchData(session, { silentList: true });
      toast.success(t('success_title'), { id, description: t('withdraw_success'), duration: 4000, dismissible: true, closeButton: true });
    } catch (error: unknown) {
      console.error('[Withdraw Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        toast.error(t('error_title'), { id, description: t('session_expired'), duration: 5000, dismissible: true, closeButton: true });
        return;
      }
      const err = error as { message?: string; kind?: string; error?: string };
      
      let errorKey = err?.kind || err?.error;
      if (errorKey?.includes('#')) {
        errorKey = errorKey.split('#')[1];
      }

      let displayMessage = (err?.message !== 'Invalid Request' && err?.message && err.message !== errorKey) 
        ? err.message 
        : t('failed');

      if (errorKey) {
        try {
          const translated = t(errorKey as Parameters<typeof t>[0]);
          if (translated && translated !== errorKey) {
            displayMessage = translated;
          }
        } catch {
          if (errorKey.includes('_')) displayMessage = errorKey;
        }
      }
      
      toast.error(t('error_title'), { id, description: displayMessage, duration: 5000, dismissible: true, closeButton: true });
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateSettings = async (
    domain: string,
    patch: DomainSettingsPatch,
  ): Promise<boolean> => {
    if (!session) return false;
    setActionLoading(true);
    const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) throw new Error('Client setup failed');

      const input: NetAtpassportVerifyUpdate.Input & { expectedOAuthClientId?: string } = {
        domain,
        ...(patch.appInfoSources !== undefined ? { appInfoSources: patch.appInfoSources } : {}),
        ...(patch.appName !== undefined ? { appName: patch.appName } : {}),
        ...(patch.isPublic !== undefined ? { isPublic: patch.isPublic } : {}),
        ...(patch.privacyPolicyUrl !== undefined ? { privacyPolicyUrl: patch.privacyPolicyUrl } : {}),
        ...(patch.termsOfServiceUrl !== undefined ? { termsOfServiceUrl: patch.termsOfServiceUrl } : {}),
        ...(patch.oauthClientId !== undefined ? { oauthClientId: patch.oauthClientId } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.categorySlugs !== undefined ? { categorySlugs: patch.categorySlugs } : {}),
        ...(patch.boardingUrl !== undefined ? { boardingUrl: patch.boardingUrl } : {}),
        ...(patch.syncMetadata !== undefined ? { syncMetadata: patch.syncMetadata } : {}),
        ...(patch.expectedOAuthClientId !== undefined
          ? { expectedOAuthClientId: patch.expectedOAuthClientId }
          : {}),
      };
      const res = await proxyClient.post('net.atpassport.verify.update', { input }) as { data?: NetAtpassportVerifyUpdate.Output };
      if (!res?.data?.success) {
        throw new Error(res?.data?.error || 'failed');
      }

      if (res.data.updatedDomain) {
        const updated = res.data.updatedDomain;
        setDomains(previous => previous.map(item => item.domain === updated.domain ? updated : item));
        if (patch.appInfoSources && patch.appInfoSources.some(isExternalAppInfoSource)) {
          void proxyClient.get('net.atpassport.verify.list', { params: { refreshDomain: updated.domain } })
            .then(({ data }) => {
              const fresh = 'domains' in data ? data.domains[0] : undefined;
              if (fresh?.domain === updated.domain) setDomains(items => items.map(item => item === updated ? fresh : item));
            }).catch(() => { /* Revalidate when the list is opened again. */ });
        }
      } else {
        await fetchData(session, { silentList: true });
      }
      toast.success(t('success_title'), { id, description: t('update_success'), duration: 4000, dismissible: true, closeButton: true });
      return true;
    } catch (error: unknown) {
      console.error('[Update Settings Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        toast.error(t('error_title'), { id, description: t('session_expired'), duration: 5000, dismissible: true, closeButton: true });
        return false;
      }
      const err = error as { message?: string; kind?: string; error?: string };
      let errorKey = err?.kind || err?.error || err?.message;
      if (errorKey?.includes('#')) {
        errorKey = errorKey.split('#')[1];
      }
      const knownErrorKeys: Record<string, string> = {
        app_info_not_found: 'app_info_not_found',
        app_info_lookup_failed: 'app_info_lookup_failed',
        atstore_not_found: 'atstore_not_found',
        atstore_lookup_failed: 'atstore_lookup_failed',
        invalid_policy_url: 'invalid_policy_url',
        invalid_oauth_client_id: 'invalid_oauth_client_id',
        oauth_metadata_fetch_failed: 'oauth_metadata_fetch_failed',
        invalid_oauth_metadata: 'invalid_oauth_metadata',
        oauth_metadata_invalid: 'invalid_oauth_metadata',
        invalid_description: 'invalid_description',
        invalid_category: 'invalid_category',
        invalid_boarding_url: 'invalid_boarding_url',
        invalid_boarding_mode: 'invalid_boarding_mode',
        policy_required: 'policy_required',
        conflict: 'update_conflict',
      };
      const sourceName = patch.appInfoSources?.includes('tokimeki') ? t('source_tokimeki') : 'at-store';
      const translationKey = errorKey ? knownErrorKeys[errorKey] : undefined;
      const message = translationKey
        ? (translationKey === 'app_info_not_found' || translationKey === 'app_info_lookup_failed'
            ? t(translationKey as 'app_info_not_found' | 'app_info_lookup_failed', { source: sourceName })
            : t(translationKey as Parameters<typeof t>[0]))
        : t('failed_to_update_settings');
      if (errorKey === 'conflict') {
        await fetchData(session, { silentList: true });
      }
      toast.error(t('error_title'), { id, description: message, duration: 5000, dismissible: true, closeButton: true });
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const handleFetchOAuthMetadata = useCallback(async (
    domain: string,
    clientId: string,
  ): Promise<OAuthMetadataFetchResult> => {
    const proxyClient = getProxyClient();
    if (!proxyClient) return { ok: false, error: 'unauthorized' };

    const normalizeError = (raw?: string) => {
      if (!raw) return undefined;
      const code = raw.includes('#') ? raw.split('#')[1] : raw;
      return code === 'oauth_metadata_invalid' ? 'invalid_oauth_metadata' : code;
    };

    const handleStatusFailure = async (
      status?: number,
    ): Promise<OAuthMetadataFetchResult | null> => {
      if (status === 401) {
        await handleLogout();
        toast.error(t('error_title'), { description: t('session_expired'), duration: 5000 });
        return { ok: false, error: 'unauthorized' };
      }
      if (status === 403) return { ok: false, error: 'forbidden' };
      if (status === 429) return { ok: false, error: 'rate_limited' };
      return null;
    };

    try {
      const res = await proxyClient.post('net.atpassport.verify.update', {
        input: { domain, oauthClientId: clientId, dryRun: true },
      }) as {
        status?: number;
        ok?: boolean;
        data?: {
          success?: boolean;
          error?: string;
          oauthMetadata?: {
            oauthClientId?: string | null;
            appName?: string | null;
            appUrl?: string | null;
            privacyPolicyUrl?: string | null;
            termsOfServiceUrl?: string | null;
          } | null;
        };
      };
      const statusFailure = await handleStatusFailure(res?.status);
      if (statusFailure) return statusFailure;
      const data = res?.data;
      if (data?.success && data.oauthMetadata) {
        return { ok: true, metadata: data.oauthMetadata };
      }
      if (data?.success) {
        return { ok: false, error: 'invalid_oauth_metadata' };
      }
      return {
        ok: false,
        error: normalizeError(data?.error) ?? 'oauth_metadata_fetch_failed',
      };
    } catch (error: unknown) {
      const err = error as { status?: number; kind?: string; error?: string; message?: string };
      const statusFailure = await handleStatusFailure(
        typeof err?.status === 'number' ? err.status : undefined,
      );
      if (statusFailure) return statusFailure;
      if (isSessionExpiredError(error)) {
        await handleLogout();
        toast.error(t('error_title'), { description: t('session_expired'), duration: 5000 });
        return { ok: false, error: 'unauthorized' };
      }
      return {
        ok: false,
        error: normalizeError(err?.kind || err?.error) || 'oauth_metadata_fetch_failed',
      };
    }
  }, [getProxyClient, handleLogout, t]);

  // 認証中はモーダルで待機表示（Portal 先の準備後、同じ寸法のまま Dialog へ切り替わる）
  if (authenticating) {
    return (
      <PortalAuthStatus
        title={t('authenticating_title')}
        description={t('authenticating_message', { domain: 'atproto', pds: 'PDS' })}
      />
    );
  }

  if (authStatus === 'idle') {
    return <PortalLoading />;
  }

  const showMockLoginButtons =
    typeof window !== 'undefined' &&
    (window.location.port === '3001' || window.location.hostname === 'localhost');

  if (!session) {
    return (
      <section className="mx-auto my-[3vh] box-border w-full max-w-[420px] rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
        <div className="flex flex-col gap-5">
          <p className="m-0 text-center text-sm leading-[1.8] text-balance text-muted-foreground">
            {t('description')}
          </p>
          {!showManualInput ? (
            <div className="flex flex-col gap-3">
              <Button
                ref={passportLoginButtonRef}
                type="button"
                size="lg"
                className="w-full"
                onClick={handlePassportLogin}
                disabled={actionLoading}
                aria-busy={actionLoading || undefined}
              >
                {actionLoading ? (
                  <IconLoader2
                    aria-hidden="true"
                    size={20}
                    strokeWidth={1.75}
                    className="animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <AtPassportIcon size={24} aria-hidden="true" className="size-6 shrink-0" />
                )}
                {t('passport_login')}
              </Button>

              <Button
                ref={manualToggleButtonRef}
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  requestFocus('manualInput');
                  setShowManualInput(true);
                }}
              >
                {t('manual_handle_input')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor={handleInputId}>{t('login_handle')}</Label>
                <Input
                  ref={handleInputRef}
                  id={handleInputId}
                  type="text"
                  placeholder="example.bsky.social"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.currentTarget.value)}
                />
              </div>
              <Button
                ref={manualLoginButtonRef}
                type="button"
                size="lg"
                className="w-full"
                onClick={() => {
                  void handleLogin();
                }}
                disabled={authenticating}
                aria-busy={authenticating || undefined}
              >
                {authenticating ? (
                  <IconLoader2
                    aria-hidden="true"
                    size={20}
                    strokeWidth={1.75}
                    className="animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <IconLogin aria-hidden="true" size={18} strokeWidth={1.75} />
                )}
                {t('login_button')}
              </Button>

              {/* E2E / Development only button */}
              {showMockLoginButtons && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    void handleLogin('test.bsky.social');
                  }}
                >
                  <IconShieldCheck aria-hidden="true" size={18} strokeWidth={1.75} />
                  Mock Login (E2E)
                </Button>
              )}

              {/* Even simpler mock for UI testing */}
              {showMockLoginButtons && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleMockLogin}
                >
                  <IconShieldCheck aria-hidden="true" size={18} strokeWidth={1.75} />
                  Skip Login (E2E Mock)
                </Button>
              )}

              <Button
                ref={manualToggleButtonRef}
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => {
                  requestFocus('manualToggle');
                  setShowManualInput(false);
                }}
              >
                <IconArrowLeft aria-hidden="true" size={16} strokeWidth={1.75} />
                {t('go_back')}
              </Button>
            </div>
          )}
        </div>
      </section>
    );
  }

  const displayName = profile?.displayName || profile?.handle || session.info.sub;
  const handleLabel = profile?.handle || session.info.sub;
  const avatarFallback = displayName.trim().slice(0, 1).toUpperCase() || '?';

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className={portalAccountBar}>
        <div className="flex items-center justify-between gap-2 min-[417px]:gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Avatar className="size-[34px] shrink-0">
              {profile?.avatar ? <AvatarImage src={profile.avatar} alt="" /> : null}
              <AvatarFallback aria-hidden="true">{avatarFallback}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="min-w-0 truncate text-sm font-semibold text-foreground">
                {displayName}
              </span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                @{handleLabel}
              </span>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t('logout')}
            className="shrink-0"
            onClick={handleLogout}
          >
            <IconLogout aria-hidden="true" size={16} strokeWidth={1.75} />
            <span className="max-[416px]:sr-only">{t('logout')}</span>
          </Button>
        </div>
      </div>

      <DomainList
        domains={domains}
        categories={categories}
        onWithdraw={handleWithdraw}
        onUpdateSettings={handleUpdateSettings}
        onFetchOAuthMetadata={handleFetchOAuthMetadata}
        loading={actionLoading}
        listLoading={listLoading}
        selectedDomainName={selectedDomainName}
        onSelectDomain={setSelectedDomainName}
        isAdding={isAdding}
        onAddNewChange={setIsAdding}
        addNewView={
          <div className="flex min-w-0 flex-col gap-6">
            <div className={portalDetailHeader}>
              <h2
                id="new-app-registration-heading"
                tabIndex={-1}
                className="m-0 min-w-0 font-heading text-xl leading-[1.3] font-bold [overflow-wrap:anywhere]"
              >
                {t('new_app_registration')}
              </h2>
            </div>
            <VerifyDomainStepper
              key={isAdding ? 'active-add' : 'inactive-add'}
              did={session.info.sub}
              handle={profile?.handle || undefined}
              registeredDomains={domains.map(d => d.domain)}
              onVerifyOAuth={handleVerifyOAuth}
              onVerifyFile={handleVerifyFile}
              loading={actionLoading}
            />
          </div>
        }
      />
    </div>
  );
}
