'use client';

import { Globe, Plane } from 'lucide-react';
import { toast } from 'sonner';
import { AuthAccountItem } from "./AuthAccountItem";
import { RegisterForm } from "./RegisterForm";
import { CancelReturnLink } from "./CancelReturnLink";
import { useTranslations } from "next-intl";
import { useState, useEffect, useRef, useCallback } from 'react';
import { useTopLoader } from 'nextjs-toploader';
import { touchSessionAction } from '@/lib/actions';
import { useHandleActions } from './useHandleActions';
import { type AssociationWithProfile } from '@/lib/models';
import {
  DEPARTURE_DELAY_MS,
  getExpressDelayMs,
  scheduleCallbackRedirect,
  type ExpressDelay,
} from '@/lib/callback-redirect';
import { PassportCard } from './PassportCard';
import visual from './PassportVisual.module.css';
import { PassportBook } from './PassportBook';
import { FirstUseNotice } from './FirstUseNotice';
import { BrandIcon } from './BrandIcon';
import styles from './AssociationList.module.css';
import { IconAlertTriangle, IconArrowLeft, IconExternalLink } from '@tabler/icons-react';
import { useProfileStore } from '@/lib/profile-store';
import { cn } from 'cn';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

export interface AuthBoardingConfig {
  domain: string;
  boardingUrl: string;
}

const FOCUS_RETRY_INTERVAL_MS = 50;
const FOCUS_RETRY_LIMIT = 10;
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusAfterDelete(
  did: string,
  index: number,
  root: HTMLElement | null,
  attempt = 0,
) {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-auth-account-row]'));
  const deletedRow = rows.find(row => row.dataset.authAccountDid === did);

  if (!deletedRow) {
    if (rows.length > 0) {
      const nextRow = rows[Math.min(index, rows.length - 1)];
      const nextMenuButton = nextRow?.querySelector<HTMLElement>(
        '[data-auth-account-menu]:not([disabled])'
      );
      if (nextMenuButton) {
        nextMenuButton.focus();
        return;
      }
      const nextSelectButton = nextRow?.querySelector<HTMLElement>(
        '[data-testid="auth-account-select"]:not([disabled])'
      );
      if (nextSelectButton) {
        nextSelectButton.focus();
        return;
      }
    } else {
      const handleInput = document.querySelector<HTMLInputElement>('input[name="handle"]');
      if (handleInput) {
        handleInput.focus();
        return;
      }
    }
  }

  if (attempt >= FOCUS_RETRY_LIMIT) {
    if (!deletedRow) {
      const fallback = root?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      fallback?.focus();
    }
    return;
  }

  window.setTimeout(
    () => focusAfterDelete(did, index, root, attempt + 1),
    FOCUS_RETRY_INTERVAL_MS
  );
}

function safeHttpsUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function isBackForwardNavigation(): boolean {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return false;
  }
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  // Navigation timing describes the loaded document, even after client-side routing.
  return entry?.type === 'back_forward' && entry.name === window.location.href.split('#')[0];
}

function formatDepartureDate(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

export function AuthAccountList({
  initialItems,
  callback,
  atpstate,
  domain,
  isVerified = false,
  isLoopback = false,
  expressLogin = false,
  expressTargetDid = null,
  expressDelay = 'normal',
  appOrigin = '',
  requiresConfirmation = false,
  secureCompletion = false,
  cancelUrl = null,
  boarding = null,
  termsOfServiceUrl,
  privacyPolicyUrl,
}: {
  initialItems: AssociationWithProfile[];
  callback: string;
  atpstate?: string;
  domain: string;
  isVerified?: boolean;
  isLoopback?: boolean;
  expressLogin?: boolean;
  expressTargetDid?: string | null;
  expressDelay?: ExpressDelay;
  /** Normalized scheme/host/port shown and verified for first-use consent. */
  appOrigin?: string;
  /** Server-computed first-use state for this session and appOrigin. */
  requiresConfirmation?: boolean;
  /** Complete verified-app callbacks through the server-side consent check. */
  secureCompletion?: boolean;
  /** Set only for clients that opted in to error callbacks. */
  cancelUrl?: string | null;
  /** Set when launching via /authentication?boarding=<domain>. */
  boarding?: AuthBoardingConfig | null;
  termsOfServiceUrl?: string;
  privacyPolicyUrl?: string;
}) {
  const t = useTranslations('Auth');
  const topLoader = useTopLoader();
  const topLoaderRef = useRef(topLoader);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    topLoaderRef.current = topLoader;
  });

  const profiles = useProfileStore(state => state.profiles);
  const items = initialItems.map(item => ({
    ...item,
    profile: item.profile ?? profiles[item.did] ?? null,
  }));

  const hasItems = initialItems.length > 0;
  // Signing in to an app counts as use (365-day retention)
  useEffect(() => {
    if (hasItems) touchSessionAction().catch(() => {});
  }, [hasItems]);

  const expressDelayMs = getExpressDelayMs(expressDelay);
  const [autoCancelled, setAutoCancelled] = useState(false);
  const [verificationLost, setVerificationLost] = useState(false);
  const [confirmationRequired, setConfirmationRequired] = useState(requiresConfirmation);
  const [confirmationOrigin, setConfirmationOrigin] = useState(appOrigin);
  const [buttonPaused, setButtonPaused] = useState(false);
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );
  const [windowBlurred, setWindowBlurred] = useState(false);
  const [externalFocusPaused, setExternalFocusPaused] = useState(false);
  const [countdownGeneration, setCountdownGeneration] = useState(0);
  const [expressStamped, setExpressStamped] = useState(false);
  const remainingMsRef = useRef(expressDelayMs);
  const shouldResetOnCleanupRef = useRef(false);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const boardingAbortRef = useRef<(() => void) | null>(null);
  const effectivePaused = buttonPaused || pageHidden || windowBlurred || externalFocusPaused;

  useEffect(() => {
    return () => {
      boardingAbortRef.current?.();
      boardingAbortRef.current = null;
    };
  }, []);

  // Skip handle selection on verified non-loopback apps for the targeted handle (or single handle).
  const targetItem = expressTargetDid
    ? initialItems.find((item) => item.did === expressTargetDid) ?? null
    : initialItems.length === 1
      ? initialItems[0]
      : null;

  const effectiveVerified = isVerified && !verificationLost;
  const effectiveAppOrigin = confirmationOrigin || appOrigin;
  const shouldAutoSelect =
    expressLogin && !confirmationRequired && !autoCancelled && targetItem !== null && effectiveVerified && !isLoopback;
  const autoItem = shouldAutoSelect ? targetItem : null;
  const autoDid = autoItem?.did;
  const autoHandle = autoItem?.handle;
  const autoPdsUrl = autoItem?.pdsUrl;

  const [departureDate, setDepartureDate] = useState<string | null>(() =>
    shouldAutoSelect ? formatDepartureDate() : null
  );
  const [selectedItem, setSelectedItem] = useState<AssociationWithProfile | null>(autoItem);
  const [isAutoSelected, setIsAutoSelected] = useState(shouldAutoSelect);

  const resetCountdown = useCallback(() => {
    shouldResetOnCleanupRef.current = true;
    remainingMsRef.current = expressDelayMs;
    setCountdownGeneration((g) => g + 1);
  }, [expressDelayMs]);

  const handleCancelAutoSelect = useCallback(() => {
    shouldResetOnCleanupRef.current = false;
    setButtonPaused(false);
    setExternalFocusPaused(false);
    setExpressStamped(false);
    remainingMsRef.current = expressDelayMs;
    setAutoCancelled(true);
    setIsAutoSelected(false);
    setSelectedItem(null);
    setDepartureDate(null);
    topLoaderRef.current.done?.();
  }, [expressDelayMs]);

  const startRedirectRequest = useCallback((endpoint: string, body: Record<string, unknown>) => {
    boardingAbortRef.current?.();
    let cancelled = false;
    let redirectUrl: string | null = null;
    let delayElapsed = false;
    let timer: number | undefined = window.setTimeout(() => {
      delayElapsed = true;
      timer = undefined;
      if (!cancelled && redirectUrl) {
        window.location.replace(redirectUrl);
      }
    }, DEPARTURE_DELAY_MS);

    boardingAbortRef.current = () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    void fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(async (res) => {
        if (!res.ok) {
          let code: string | undefined;
          let errorAppOrigin: string | undefined;
          try {
            const errorData = (await res.json()) as { error?: unknown; appOrigin?: unknown };
            if (typeof errorData.error === 'string') code = errorData.error;
            if (typeof errorData.appOrigin === 'string') errorAppOrigin = errorData.appOrigin;
          } catch {
            // Ignore non-JSON error bodies and fall back to the generic failure UI.
          }
          throw Object.assign(new Error('authentication_start_failed'), { code, appOrigin: errorAppOrigin });
        }
        const data = (await res.json()) as { redirectUrl?: unknown };
        if (typeof data.redirectUrl !== 'string' || !data.redirectUrl) {
          throw new Error('invalid_redirect_url');
        }
        if (cancelled) return;
        redirectUrl = data.redirectUrl;
        if (delayElapsed) {
          window.location.replace(redirectUrl);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
        topLoaderRef.current.done?.();
        setSelectedItem(null);
        setDepartureDate(null);
        const errorCode = error instanceof Error
          ? (error as Error & { code?: unknown }).code
          : undefined;
        if (errorCode === 'verification_required') {
          setVerificationLost(true);
          setConfirmationRequired(false);
          setAutoCancelled(true);
          setExpressStamped(false);
          setIsAutoSelected(false);
        } else if (errorCode === 'confirmation_required') {
          const errorAppOrigin = (error as Error & { appOrigin?: unknown }).appOrigin;
          setConfirmationRequired(true);
          if (typeof errorAppOrigin === 'string' && errorAppOrigin) {
            setConfirmationOrigin(errorAppOrigin);
          }
          setAutoCancelled(true);
          setExpressStamped(false);
          setIsAutoSelected(false);
        }
        toast.error(t('boarding_error_title'), {
          description: t('boarding_failed'),
          duration: 5000,
        });
      });
  }, [t]);

  const startBoarding = useCallback((boardingDomain: string, did: string, confirm = false) => {
    startRedirectRequest('/api/boarding/start', {
      domain: boardingDomain,
      did,
      appOrigin: effectiveAppOrigin,
      ...(confirm ? { confirm: true } : {}),
    });
  }, [effectiveAppOrigin, startRedirectRequest]);

  const startServerCompletion = useCallback((
    item: AssociationWithProfile,
    confirm = false,
    express = false,
  ) => {
    startRedirectRequest('/api/authentication/complete', {
      callback,
      atpstate,
      did: item.did,
      ...(confirm ? { confirm: true } : {}),
      ...(express ? { express: true } : {}),
      ...(effectiveVerified ? { verified: true } : {}),
    });
  }, [atpstate, callback, effectiveVerified, startRedirectRequest]);

  useEffect(() => {
    if (!shouldAutoSelect || expressStamped || !autoDid || !autoHandle || !autoPdsUrl) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setPageHidden(true);
        resetCountdown();
      } else {
        setPageHidden(false);
        resetCountdown();
      }
    };

    const handleWindowBlur = () => {
      setWindowBlurred(true);
      resetCountdown();
    };

    const handleWindowFocus = () => {
      setWindowBlurred(false);
      resetCountdown();
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !cancelButtonRef.current?.contains(target)) {
        resetCountdown();
        if (
          target instanceof Element &&
          !target.closest('header, [role="menu"], [role="dialog"], [role="listbox"], a, button')
        ) {
          setExternalFocusPaused(false);
        }
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof Node && !cancelButtonRef.current?.contains(target)) {
        resetCountdown();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof Element && !cancelButtonRef.current?.contains(target)) {
        setExternalFocusPaused(true);
        resetCountdown();
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (!next || (next instanceof Node && cancelButtonRef.current?.contains(next))) {
        setExternalFocusPaused(false);
        resetCountdown();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, resetCountdown]);

  useEffect(() => {
    if (!shouldAutoSelect || expressStamped || !autoDid || !autoHandle || !autoPdsUrl) return;
    if (isBackForwardNavigation()) {
      const id = window.setTimeout(handleCancelAutoSelect, 0);
      return () => window.clearTimeout(id);
    }

    if (effectivePaused) {
      topLoaderRef.current.done?.();
      return;
    }

    shouldResetOnCleanupRef.current = false;
    topLoaderRef.current.start();
    const startedAt = Date.now();
    const delayMs = remainingMsRef.current;
    const timer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setDepartureDate(formatDepartureDate());
      setExpressStamped(true);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      if (shouldResetOnCleanupRef.current) {
        remainingMsRef.current = expressDelayMs;
      } else {
        const elapsed = Date.now() - startedAt;
        remainingMsRef.current = Math.max(500, delayMs - elapsed);
      }
    };
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, effectivePaused, countdownGeneration, expressDelayMs, handleCancelAutoSelect]);

  useEffect(() => {
    if (!shouldAutoSelect || !expressStamped || !autoDid || !autoHandle || !autoPdsUrl) return;
    topLoaderRef.current.start();
    if (boarding) {
      startBoarding(boarding.domain, autoDid);
      return () => {
        boardingAbortRef.current?.();
        boardingAbortRef.current = null;
      };
    }
    if (secureCompletion && autoItem) {
      startServerCompletion(autoItem, false, true);
      return () => {
        boardingAbortRef.current?.();
        boardingAbortRef.current = null;
      };
    }
    return scheduleCallbackRedirect(
      callback,
      { did: autoDid, handle: autoHandle, pdsUrl: autoPdsUrl },
      atpstate,
      { delayMs: DEPARTURE_DELAY_MS, alwaysWait: true },
    );
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, autoItem, callback, atpstate, boarding, secureCompletion, startBoarding, startServerCompletion]);

  useEffect(() => {
    if (!shouldAutoSelect) return;
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        handleCancelAutoSelect();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [shouldAutoSelect, handleCancelAutoSelect]);

  useEffect(() => {
    const missing = initialItems.filter(item => !item.profile).map(item => item.did);
    if (missing.length) {
      void useProfileStore.getState().fetchProfiles(missing).catch(() => {});
    }
  }, [initialItems]);

  const normalizePds = (url: string) => {
    try {
      const hostname = new URL(url).hostname;
      if (hostname.endsWith('.bsky.network')) {
        return 'bsky.social';
      }
      return hostname;
    } catch {
      return '';
    }
  };

  const { pending, handleMove, handleRefresh, handleDelete } = useHandleActions();

  const handleSelect = (item: AssociationWithProfile) => {
    setIsAutoSelected(false);
    setSelectedItem(item);
    setDepartureDate(formatDepartureDate());

    if (boarding) {
      topLoaderRef.current.start();
      startBoarding(boarding.domain, item.did, true);
    } else if (secureCompletion) {
      topLoaderRef.current.start();
      startServerCompletion(item, true);
    }
  };

  const activeSelectedItem = selectedItem
    ? {
        ...selectedItem,
        profile: selectedItem.profile ?? profiles[selectedItem.did] ?? null,
      }
    : null;

  const firstUseOrigin = effectiveAppOrigin || domain;
  const safeTerms = safeHttpsUrl(termsOfServiceUrl);
  const safePrivacy = safeHttpsUrl(privacyPolicyUrl);
  const hasLegalLinks = Boolean(safeTerms || safePrivacy);
  const legalLinkItems = (
    <>
      {safeTerms && (
        <a
          href={safeTerms}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-primary transition-colors duration-150 hover:bg-accent hover:underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card"
        >
          <span>{t('terms_of_service')}</span>
          <IconExternalLink
            size={14}
            strokeWidth={1.75}
            className="shrink-0 opacity-70"
            aria-hidden="true"
          />
        </a>
      )}
      {safePrivacy && (
        <a
          href={safePrivacy}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-primary transition-colors duration-150 hover:bg-accent hover:underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card"
        >
          <span>{t('privacy_policy')}</span>
          <IconExternalLink
            size={14}
            strokeWidth={1.75}
            className="shrink-0 opacity-70"
            aria-hidden="true"
          />
        </a>
      )}
    </>
  );
  const legalLinks = hasLegalLinks ? (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
      {legalLinkItems}
    </div>
  ) : null;

  if (departureDate && activeSelectedItem) {
    const pds = normalizePds(activeSelectedItem.pdsUrl);
    const pdsHostname = (() => {
      try {
        return new URL(activeSelectedItem.pdsUrl).hostname;
      } catch {
        return activeSelectedItem.pdsUrl;
      }
    })();
    const showDepartureStamp = !isAutoSelected || expressStamped;
    const departureName = activeSelectedItem.profile?.displayName || activeSelectedItem.handle;
    const departureInitial = departureName.trim().charAt(0).toUpperCase();
    const routeNode = (hidden = false) => (
      <div className={hidden ? `${styles.route} ${styles.routeSizer}` : styles.route} aria-hidden="true">
        <div className={styles.routeNode}>
          <BrandIcon size={28} />
        </div>
        <div className={styles.routeTrack} data-waiting={hidden || undefined}>
          <span className={styles.routeTrail} />
          <Plane size={20} className={styles.routePlane} />
        </div>
        <div className={styles.routeDest}>
          <Globe size={26} strokeWidth={1.6} className={styles.routeDestIcon} />
          <bdi dir="ltr" className={styles.routeDestText}>{domain}</bdi>
        </div>
      </div>
    );
    return (
      <div>
        <h1 className="sr-only">{t('departure', { domain })}</h1>
        <div className={visual.departing}>
          <PassportCard
            name={departureName}
            handle={activeSelectedItem.handle}
            pds={pdsHostname}
            departure={showDepartureStamp ? { domain, date: departureDate } : undefined}
            pendingDeparture={
              showDepartureStamp
                ? undefined
                : {
                    durationMs: expressDelayMs,
                    paused: effectivePaused,
                    resetKey: countdownGeneration,
                    domain,
                    destinationText: t('express_destination', { domain }),
                    statusText: effectivePaused ? t('express_paused') : t('express_auto_departing'),
                  }
            }
            portrait={
              <Avatar className={cn(visual.photo, 'rounded-md')}>
                {activeSelectedItem.profile?.avatar && (
                  <AvatarImage
                    src={activeSelectedItem.profile.avatar}
                    alt=""
                    className="object-cover"
                  />
                )}
                <AvatarFallback className="rounded-md bg-muted text-lg font-semibold text-muted-foreground">
                  {departureInitial}
                </AvatarFallback>
              </Avatar>
            }
            footer={
              <div className={styles.departureStub}>
                <div className={styles.departureStubGrid}>
                  {showDepartureStamp ? (
                    routeNode(false)
                  ) : (
                    <>
                      {routeNode(true)}
                      <div className={styles.expressCancelBox}>
                        <Button
                          ref={cancelButtonRef}
                          type="button"
                          variant="outline"
                          size="sm"
                          data-paused={effectivePaused || undefined}
                          className="data-[paused=true]:border-primary data-[paused=true]:text-primary"
                          onMouseEnter={() => setButtonPaused(true)}
                          onMouseLeave={() => setButtonPaused(false)}
                          onFocus={() => setButtonPaused(true)}
                          onBlur={() => setButtonPaused(false)}
                          onClick={handleCancelAutoSelect}
                        >
                          <IconArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                          {t('choose_manually')}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
                <span role="status" className="sr-only">
                  {t('authenticating_message', { domain, pds })}
                </span>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <PassportBook
        variant="refreshed"
        title={t('title')}
        destination={{ label: t('destination'), domain }}
      >
        <div className="relative z-10 bg-brand-paper dark:bg-card">
          {confirmationRequired && (
            <FirstUseNotice
              title={t('first_use_title')}
              notice={t('first_use_notice')}
              origin={firstUseOrigin}
              footer={legalLinks}
            />
          )}

          {(isLoopback || !effectiveVerified) && (
            <div className="px-4 pt-4 sm:px-5">
              <Alert variant="warning">
                <IconAlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
                <AlertTitle>
                  {isLoopback ? t('loopback_warning_title') : t('unverified_domain_title')}
                </AlertTitle>
                <AlertDescription>
                  <p className="text-xs leading-[1.65] text-warning-subtle-foreground">
                    {isLoopback
                      ? t('loopback_warning_message')
                      : t('unverified_domain_message', { domain })}
                  </p>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {!confirmationRequired && legalLinks && (
            <div className="mx-4 mt-4 rounded-lg border border-border bg-muted/40 px-2 py-1 sm:mx-5">
              {legalLinks}
            </div>
          )}

          {items.length === 0 ? (
            <div className="flex flex-col gap-4 px-5 py-6 [overflow-wrap:anywhere]">
              <p className="text-base font-semibold text-foreground">{t('no_accounts')}</p>
              <RegisterForm handleCount={0} ledger />
            </div>
          ) : (
            <>
              <div className="flex flex-col divide-y divide-border">
                {items.map((item, index) => (
                  <AuthAccountItem
                    key={item.did}
                    item={item}
                    callback={callback}
                    atpstate={atpstate}
                    onSelect={handleSelect}
                    onRefresh={() => handleRefresh(item.did)}
                    onDelete={async () => {
                      await handleDelete(item.did, items.length === 1);
                      window.setTimeout(() => focusAfterDelete(item.did, index, rootRef.current), 0);
                    }}
                    onMoveUp={() => handleMove(item.did, 'up')}
                    onMoveDown={() => handleMove(item.did, 'down')}
                    isFirst={index === 0}
                    isLast={index === items.length - 1}
                    disabled={pending || !!departureDate}
                    index={index}
                    disableDefaultRedirect={Boolean(boarding) || secureCompletion || confirmationRequired}
                  />
                ))}
              </div>
              <div aria-hidden="true" className="mx-4 h-px bg-border" />
              <div className="px-4 py-3">
                <RegisterForm handleCount={items.length} ledger />
              </div>
            </>
          )}
        </div>
      </PassportBook>

      {cancelUrl && (
        <CancelReturnLink href={cancelUrl} label={t('cancel_and_return')} />
      )}
    </div>
  );
}
