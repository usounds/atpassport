'use client';

import { PortalLoading } from './PortalLoading';
import { Stack, Title, Text, Button, Group, Box, Paper, Avatar, Loader, TextInput, Center } from '@mantine/core';
import { IconLogin, IconLogout, IconShieldCheck, IconArrowLeft } from '@tabler/icons-react';
import styles from './Portal.module.css';
import { useState, useEffect, useLayoutEffect, useCallback, ChangeEvent, useRef } from 'react';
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
import { notifications } from '@mantine/notifications';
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

function getHostname(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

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
  const listLoading = domainsStatus === 'loading' || (Boolean(session) && domainsStatus === 'idle');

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
    markUnauthenticated();
    setSelectedDomainName(null);
    setIsAdding(false);
  }, [session, markUnauthenticated]);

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
        notifications.show({
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red'
        });
        return;
      }

      setDomainsStatus('error');
      notifications.show({
        title: t('error_title'),
        message: t('list_failed'),
        color: 'red'
      });
    }
  }, [getProxyClient, handleLogout, t, setDomains, setDomainsStatus]);

  const handleLogin = useCallback(async (handleOverride?: string) => {
    const handle = handleOverride || handleInput;
    if (!handle) return;

    if (!isActorIdentifier(handle)) {
      notifications.show({ title: t('error_title'), message: t('invalid_handle_format'), color: 'red' });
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
      
      const isFetchError = error instanceof Error && 
        (error.message.includes('fetch') || error.message.includes('NetworkError') || error.message.includes('DID'));
      
      notifications.show({ 
        title: t('error_title'), 
        message: isFetchError ? `${t('login_failed')} (${t('check_cors_hint')})` : t('login_failed'), 
        color: 'red' 
      });
    }
  }, [handleInput, t]);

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
          notifications.show({
            title: t('error_title'),
            message: t('session_expired'),
            color: 'red',
          });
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

    try {
      const result = await atp.requestHandleAssist({
        fallback: redirectToPassport,
        onError: (error) => console.debug('[Developer Portal] FedCM login ended:', error),
      });

      if (result) {
        await handleLogin(result.username);
      }
    } finally {
      if (!redirecting) {
        setActionLoading(false);
      }
    }
  }, [handleLogin, locale]);

  const handleVerifyOAuth = useCallback(async (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, manualInfo?: { appName?: string; description?: string }) => {
    if (!session) return;
    setActionLoading(true);
    const id = notifications.show({ title: t('processing'), message: '', loading: true, autoClose: false, withCloseButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) {
        notifications.update({ id, title: t('error_title'), message: 'Client setup failed', color: 'red', loading: false, autoClose: true, withCloseButton: true });
        return;
      }

      if (!profile?.handle) {
        notifications.update({ id, title: t('error_title'), message: t('invalid_domain_format'), color: 'red', loading: false, autoClose: true, withCloseButton: true });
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
      notifications.update({ id, title: t('success_title'), message: t('success_message', { domain }), color: 'green', loading: false, autoClose: true, withCloseButton: true });
      setSelectedDomainName(domain);
      setIsAdding(false);
    } catch (error: unknown) {
      console.error('[Verify Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        notifications.update({
          id,
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
          loading: false,
          autoClose: true,
          withCloseButton: true,
        });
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
      
      notifications.update({ id, title: t('error_title'), message: displayMessage, color: 'red', loading: false, autoClose: true, withCloseButton: true });
    } finally {
      setActionLoading(false);
    }
  }, [session, profile, getProxyClient, fetchData, handleLogout, t]);

  const handleVerifyFile = useCallback(async (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, method: 'file' | 'dns' = 'file', manualInfo?: { appName?: string; description?: string }) => {
    if (!session) return;
    setActionLoading(true);
    const id = notifications.show({ title: t('processing'), message: '', loading: true, autoClose: false, withCloseButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) {
        notifications.update({ id, title: t('error_title'), message: 'Client setup failed', color: 'red', loading: false, autoClose: true, withCloseButton: true });
        return;
      }

      // Simplified regex for local testing
      const domainRegex = /^([a-zA-Z0-9.-]+)(:[0-9]+)?$/;
      if (!domainRegex.test(domain.trim().toLowerCase())) {
        notifications.update({ id, title: t('error_title'), message: `${t('invalid_domain_format')} (client)`, color: 'red', loading: false, autoClose: true, withCloseButton: true });
        return;
      }

      const input: NetAtpassportVerifySubmit.Input = { domain, method, isPublic, appInfoSources, ...manualInfo, ...(boardingUrl ? { boardingUrl } : {}) };
      const { data } = await proxyClient.post('net.atpassport.verify.submit', { input }) as { data: NetAtpassportVerifySubmit.Output };
      
      if (!data.success) {
        throw { kind: data.error, message: data.error };
      }

      await fetchData(session, { silentList: true });
      notifications.update({ id, title: t('success_title'), message: t('success_message', { domain }), color: 'green', loading: false, autoClose: true, withCloseButton: true });
      setSelectedDomainName(domain.trim().toLowerCase());
      setIsAdding(false);
    } catch (error: unknown) {
      console.error('[Verify File] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        notifications.update({
          id,
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
          loading: false,
          autoClose: true,
          withCloseButton: true,
        });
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
      
      notifications.update({ id, title: t('error_title'), message: displayMessage, color: 'red', loading: false, autoClose: true, withCloseButton: true });
    } finally {
      setActionLoading(false);
    }
  }, [session, getProxyClient, fetchData, handleLogout, t]);

  const handleWithdraw = async (domain: string) => {
    if (!session) return;
    setActionLoading(true);
    const id = notifications.show({ title: t('processing'), message: '', loading: true, autoClose: false, withCloseButton: false });
    try {
      const proxyClient = getProxyClient();
      if (!proxyClient) throw new Error('Client setup failed');

      const input: NetAtpassportVerifyWithdraw.Input = { domain };
      await proxyClient.post('net.atpassport.verify.withdraw', { input });
      await fetchData(session, { silentList: true });
      notifications.update({ id, title: t('success_title'), message: t('withdraw_success'), color: 'blue', loading: false, autoClose: true, withCloseButton: true });
    } catch (error: unknown) {
      console.error('[Withdraw Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        notifications.update({
          id,
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
          loading: false,
          autoClose: true,
          withCloseButton: true,
        });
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
      
      notifications.update({ id, title: t('error_title'), message: displayMessage, color: 'red', loading: false, autoClose: true, withCloseButton: true });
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
    const id = notifications.show({ title: t('processing'), message: '', loading: true, autoClose: false, withCloseButton: false });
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
        ...(patch.category !== undefined ? { category: patch.category } : {}),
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
      notifications.update({ id, title: t('success_title'), message: t('update_success'), color: 'green', loading: false, autoClose: true, withCloseButton: true });
      return true;
    } catch (error: unknown) {
      console.error('[Update Settings Proxy] Error:', error);
      if (isSessionExpiredError(error)) {
        await handleLogout();
        notifications.update({
          id,
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
          loading: false,
          autoClose: true,
          withCloseButton: true,
        });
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
      notifications.update({ id, title: t('error_title'), message, color: 'red', loading: false, autoClose: true, withCloseButton: true });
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
        notifications.show({
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
        });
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
        notifications.show({
          title: t('error_title'),
          message: t('session_expired'),
          color: 'red',
        });
        return { ok: false, error: 'unauthorized' };
      }
      return {
        ok: false,
        error: normalizeError(err?.kind || err?.error) || 'oauth_metadata_fetch_failed',
      };
    }
  }, [getProxyClient, handleLogout, t]);

  // Only show the full-screen authenticating overlay during active OAuth/direct sign-in redirects
  if (authenticating) {
    return (
      <Center style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'var(--mantine-color-body)',
        zIndex: 1000,
        textAlign: 'center'
      }}>
        <Stack align="center" gap="md">
          <Loader size={50} variant="bars" color="blue" />
          <Text fw={600} size="xl">{t('authenticating_title')}</Text>
          <Text size="sm" c="dimmed">
            {t('authenticating_message', { domain: 'atproto', pds: 'PDS' })}
          </Text>
        </Stack>
      </Center>
    );
  }

  if (authStatus === 'idle') {
    return <PortalLoading />;
  }

  if (!session) {
    return (
      <Paper className={styles.login} radius="lg" withBorder shadow="sm">
        <Stack gap="lg">
          <Text size="sm" ta="center" className={styles.muted}>{t('description')}</Text>
          {!showManualInput ? (
            <Stack gap="sm">
              <Button
                onClick={handlePassportLogin}
                loading={actionLoading}
                disabled={actionLoading}
                leftSection={<AtPassportIcon size={24} />}
                size="md"
                radius="xl"
                fullWidth
              >
                {t('passport_login')}
              </Button>

              <Button
                variant="default"
                radius="xl"
                size="sm"
                fullWidth
                onClick={() => setShowManualInput(true)}
              >
                {t('manual_handle_input')}
              </Button>
            </Stack>
          ) : (
            <Stack gap="sm">
              <TextInput
                label={t('login_handle')}
                placeholder="example.bsky.social"
                value={handleInput}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setHandleInput(e.currentTarget.value)}
                size="md"
                radius="xl"
                autoFocus
              />
              <Button
                onClick={() => handleLogin()}
                loading={authenticating}
                leftSection={<IconLogin size={20} />}
                size="md"
                radius="xl"
                fullWidth
              >
                {t('login_button')}
              </Button>

              {/* E2E / Development only button */}
              {(typeof window !== 'undefined' && (window.location.port === '3001' || window.location.hostname === 'localhost')) && (
                <Button
                  variant="outline"
                  color="orange"
                  size="sm"
                  onClick={() => handleLogin('test.bsky.social')}
                  leftSection={<IconShieldCheck size={18} />}
                >
                  Mock Login (E2E)
                </Button>
              )}

              {/* Even simpler mock for UI testing */}
              {(typeof window !== 'undefined' && (window.location.port === '3001' || window.location.hostname === 'localhost')) && (
                <Button
                  variant="light"
                  color="violet"
                  size="sm"
                  onClick={handleMockLogin}
                  leftSection={<IconShieldCheck size={18} />}
                >
                  Skip Login (E2E Mock)
                </Button>
              )}

              <Button
                variant="default"
                radius="xl"
                size="sm"
                fullWidth
                leftSection={<IconArrowLeft size={15} aria-hidden />}
                onClick={() => setShowManualInput(false)}
              >
                {t('go_back')}
              </Button>
            </Stack>
          )}
        </Stack>
      </Paper>
    );
  }

  const pdsHost = getHostname(profile?.pdsUrl || (session.info.aud as string | undefined));

  return (
    <Stack gap="lg">
      <Box className={styles.accountBar}>
        <Group justify="space-between" align="center" wrap="nowrap" gap="md">
          <Group wrap="nowrap" gap="sm" align="center" style={{ flex: 1, minWidth: 0 }}>
            <Avatar src={profile?.avatar} radius="xl" size={34} />
            <Group gap="xs" wrap="wrap" align="baseline" style={{ flex: 1, minWidth: 0 }}>
              <Text fw={600} size="sm" truncate>
                {profile?.displayName || profile?.handle || session.info.sub}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                @{profile?.handle || session.info.sub}
              </Text>
              {pdsHost && (
                <Text size="xs" c="dimmed" truncate>
                  PDS · {pdsHost}
                </Text>
              )}
            </Group>
          </Group>
          <Button
            variant="default"
            size="xs"
            aria-label={t('logout')}
            className={styles.logout}
            onClick={handleLogout}
            leftSection={<IconLogout size={14} />}
            style={{ flexShrink: 0 }}
          >
            {t('logout')}
          </Button>
        </Group>
      </Box>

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
          <Stack gap="lg">
            <div className={styles.detailHeader}>
              <Title order={2} size="h3">{t('new_app_registration')}</Title>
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
          </Stack>
        }
      />
    </Stack>
  );
}
