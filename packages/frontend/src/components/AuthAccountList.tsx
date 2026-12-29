'use client';

import { Globe, Plane } from 'lucide-react';
import { Text, Stack, Box, Alert, Avatar, Button, VisuallyHidden, Group, Anchor } from '@mantine/core';
import { notifications } from '@mantine/notifications';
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
import {
  launchPostMessageBoarding,
  submitPostBoardingForm,
} from '@/lib/boarding-launcher';
import { PassportCard } from './PassportCard';
import visual from './PassportVisual.module.css';
import { PassportBook } from './PassportBook';
import { BrandIcon } from './BrandIcon';
import styles from './AssociationList.module.css';
import { IconAlertTriangle, IconArrowLeft, IconFileText, IconShieldLock } from '@tabler/icons-react';
import { useProfileStore } from '@/lib/profile-store';

export interface AuthBoardingConfig {
  domain: string;
  boardingUrl: string;
  mode: 'postmessage' | 'post';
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
  return entry?.type === 'back_forward';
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
  const [paused, setPaused] = useState(false);
  const [expressStamped, setExpressStamped] = useState(false);
  const [boardingCompleted, setBoardingCompleted] = useState(false);
  const remainingMsRef = useRef(expressDelayMs);
  const postTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (postTimerRef.current !== null) {
        window.clearTimeout(postTimerRef.current);
        postTimerRef.current = null;
      }
    };
  }, []);

  // Skip handle selection on verified non-loopback apps for the targeted handle (or single handle).
  // postMessage boarding requires a direct user gesture for window.open, so skip Express auto-select for it.
  const targetItem = expressTargetDid
    ? initialItems.find((item) => item.did === expressTargetDid) ?? null
    : initialItems.length === 1
      ? initialItems[0]
      : null;

  const shouldAutoSelect =
    expressLogin && !autoCancelled && targetItem !== null && isVerified && !isLoopback && boarding?.mode !== 'postmessage';
  const autoItem = shouldAutoSelect ? targetItem : null;
  const autoDid = autoItem?.did;
  const autoHandle = autoItem?.handle;
  const autoPdsUrl = autoItem?.pdsUrl;

  const [departureDate, setDepartureDate] = useState<string | null>(() =>
    shouldAutoSelect ? formatDepartureDate() : null
  );
  const [selectedItem, setSelectedItem] = useState<AssociationWithProfile | null>(autoItem);
  const [isAutoSelected, setIsAutoSelected] = useState(shouldAutoSelect);

  const handleCancelAutoSelect = useCallback(() => {
    setPaused(false);
    setExpressStamped(false);
    remainingMsRef.current = expressDelayMs;
    setAutoCancelled(true);
    setIsAutoSelected(false);
    setSelectedItem(null);
    setDepartureDate(null);
    topLoaderRef.current.done?.();
  }, [expressDelayMs]);

  useEffect(() => {
    if (!shouldAutoSelect || expressStamped || !autoDid || !autoHandle || !autoPdsUrl) return;
    if (isBackForwardNavigation()) {
      const id = window.setTimeout(handleCancelAutoSelect, 0);
      return () => window.clearTimeout(id);
    }

    if (paused) {
      topLoaderRef.current.done?.();
      return;
    }

    topLoaderRef.current.start();
    const startedAt = Date.now();
    const delayMs = remainingMsRef.current;
    const timer = window.setTimeout(() => {
      setDepartureDate(formatDepartureDate());
      setExpressStamped(true);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAt;
      remainingMsRef.current = Math.max(500, delayMs - elapsed);
    };
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, paused, handleCancelAutoSelect]);

  useEffect(() => {
    if (!shouldAutoSelect || !expressStamped || !autoDid || !autoHandle || !autoPdsUrl) return;
    topLoaderRef.current.start();
    if (boarding?.mode === 'post') {
      const timer = window.setTimeout(() => {
        submitPostBoardingForm({ domain: boarding.domain, did: autoDid, target: '_self' });
      }, DEPARTURE_DELAY_MS);
      return () => window.clearTimeout(timer);
    }
    return scheduleCallbackRedirect(
      callback,
      { did: autoDid, handle: autoHandle, pdsUrl: autoPdsUrl },
      atpstate,
      { delayMs: DEPARTURE_DELAY_MS, alwaysWait: true },
    );
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, callback, atpstate, boarding]);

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
    setBoardingCompleted(false);
    setSelectedItem(item);
    setDepartureDate(formatDepartureDate());

    if (!boarding) return;

    if (boarding.mode === 'post') {
      if (postTimerRef.current !== null) {
        window.clearTimeout(postTimerRef.current);
      }
      postTimerRef.current = window.setTimeout(() => {
        submitPostBoardingForm({ domain: boarding.domain, did: item.did, target: '_self' });
      }, DEPARTURE_DELAY_MS);
      return;
    }

    // Launch synchronously in the user-gesture call stack so Safari/iOS popup blockers allow window.open.
    void launchPostMessageBoarding({
      domain: boarding.domain,
      did: item.did,
      boardingUrl: boarding.boardingUrl,
    }).then((outcome) => {
      topLoaderRef.current.done?.();
      if (outcome.ok) {
        setBoardingCompleted(true);
        return;
      }
      setSelectedItem(null);
      setDepartureDate(null);
      const messageKey =
        outcome.reason === 'popup_blocked'
          ? 'boarding_popup_blocked'
          : outcome.reason === 'timeout'
            ? 'boarding_timeout'
            : outcome.reason === 'window_closed'
              ? 'boarding_window_closed'
              : 'boarding_failed';
      notifications.show({
        title: t('boarding_error_title'),
        message: t(messageKey),
        color: 'red',
      });
    });
  };

  const activeSelectedItem = selectedItem
    ? {
        ...selectedItem,
        profile: selectedItem.profile ?? profiles[selectedItem.did] ?? null,
      }
    : null;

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
        <VisuallyHidden component="h1">{t('departure', { domain })}</VisuallyHidden>
        <div className={visual.departing}>
          <PassportCard
            name={activeSelectedItem.profile?.displayName || activeSelectedItem.handle}
            handle={activeSelectedItem.handle}
            pds={pdsHostname}
            departure={showDepartureStamp ? { domain, date: departureDate } : undefined}
            pendingDeparture={
              showDepartureStamp
                ? undefined
                : {
                    durationMs: expressDelayMs,
                    paused,
                    domain,
                    destinationText: t('express_destination', { domain }),
                    statusText: paused ? t('express_paused') : t('express_auto_departing'),
                  }
            }
            portrait={<Avatar src={activeSelectedItem.profile?.avatar} className={visual.photo} radius="md" />}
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
                          variant="default"
                          radius="xl"
                          size="sm"
                          className={styles.expressCancelButton}
                          data-paused={paused || undefined}
                          leftSection={<IconArrowLeft size={15} aria-hidden />}
                          onMouseEnter={() => setPaused(true)}
                          onMouseLeave={() => setPaused(false)}
                          onFocus={() => setPaused(true)}
                          onBlur={() => setPaused(false)}
                          onClick={handleCancelAutoSelect}
                        >
                          {t('choose_manually')}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
                <VisuallyHidden role="status">
                  {t('authenticating_message', { domain, pds })}
                </VisuallyHidden>
                {boardingCompleted && (
                  <Stack align="center" gap="xs" mt="sm">
                    <Text size="xs" c="dimmed">{t('boarding_opened')}</Text>
                    <Button
                      variant="default"
                      radius="xl"
                      size="xs"
                      leftSection={<IconArrowLeft size={14} aria-hidden />}
                      onClick={() => {
                        setBoardingCompleted(false);
                        setSelectedItem(null);
                        setDepartureDate(null);
                      }}
                    >
                      {t('cancel')}
                    </Button>
                  </Stack>
                )}
              </div>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <Stack gap="lg">
      <PassportBook title={t('title')} destination={{ label: t('destination'), domain }}>
        {(isLoopback || !isVerified) && (
          <Alert
            color="orange"
            radius={0}
            className={styles.warning}
            icon={<IconAlertTriangle size={18} />}
            title={isLoopback ? t('loopback_warning_title') : t('unverified_domain_title')}
          >
            <Text size="xs" lh={1.65}>
              {isLoopback ? t('loopback_warning_message') : t('unverified_domain_message', { domain })}
            </Text>
          </Alert>
        )}

        {items.length === 0 ? (
          <div className={styles.body}>
            <Stack gap="md">
              <Text fw={600} size="md">{t('no_accounts')}</Text>
              <RegisterForm handleCount={0} ledger />
            </Stack>
          </div>
        ) : (
          <>
            <Stack gap={0} className={styles.rows}>
              {items.map((item, index) => (
                <AuthAccountItem
                  key={`${item.did}-${index}`}
                  item={item}
                  callback={callback}
                  atpstate={atpstate}
                  onSelect={handleSelect}
                  onRefresh={() => handleRefresh(item.did)}
                  onDelete={() => handleDelete(item.did, items.length === 1)}
                  onMoveUp={() => handleMove(item.did, 'up')}
                  onMoveDown={() => handleMove(item.did, 'down')}
                  isFirst={index === 0}
                  isLast={index === items.length - 1}
                  disabled={pending || !!departureDate}
                  index={index}
                  disableDefaultRedirect={Boolean(boarding)}
                />
              ))}
            </Stack>
            <Box className={styles.add}>
              <RegisterForm handleCount={items.length} ledger />
            </Box>
          </>
        )}
      </PassportBook>

      {(() => {
        const safeTerms = safeHttpsUrl(termsOfServiceUrl);
        const safePrivacy = safeHttpsUrl(privacyPolicyUrl);
        if (!safeTerms && !safePrivacy) return null;
        return (
          <Group justify="center" gap="md" wrap="wrap">
            {safeTerms && (
              <Anchor
                href={safeTerms}
                target="_blank"
                rel="noopener noreferrer"
                size="xs"
                c="dimmed"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <IconFileText size={13} aria-hidden />
                <span>{t('terms_of_service')}</span>
              </Anchor>
            )}
            {safePrivacy && (
              <Anchor
                href={safePrivacy}
                target="_blank"
                rel="noopener noreferrer"
                size="xs"
                c="dimmed"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <IconShieldLock size={13} aria-hidden />
                <span>{t('privacy_policy')}</span>
              </Anchor>
            )}
          </Group>
        );
      })()}

      {cancelUrl && (
        <CancelReturnLink href={cancelUrl} label={t('cancel_and_return')} />
      )}
    </Stack>
  );
}
