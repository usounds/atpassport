'use client';

import { Globe, Plane } from 'lucide-react';
import { Text, Stack, Box, Alert, Avatar, Button, VisuallyHidden } from '@mantine/core';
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
import { BrandIcon } from './BrandIcon';
import styles from './AssociationList.module.css';
import { IconAlertTriangle, IconArrowLeft } from '@tabler/icons-react';
import { useProfileStore } from '@/lib/profile-store';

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
  const remainingMsRef = useRef(expressDelayMs);

  // Skip handle selection on verified non-loopback apps for the targeted handle (or single handle).
  const targetItem = expressTargetDid
    ? initialItems.find((item) => item.did === expressTargetDid) ?? null
    : initialItems.length === 1
      ? initialItems[0]
      : null;

  const shouldAutoSelect =
    expressLogin && !autoCancelled && targetItem !== null && isVerified && !isLoopback;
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
    return scheduleCallbackRedirect(
      callback,
      { did: autoDid, handle: autoHandle, pdsUrl: autoPdsUrl },
      atpstate,
      { delayMs: DEPARTURE_DELAY_MS, alwaysWait: true },
    );
  }, [shouldAutoSelect, expressStamped, autoDid, autoHandle, autoPdsUrl, callback, atpstate]);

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
            pendingDeparture={showDepartureStamp ? undefined : { durationMs: expressDelayMs, paused, domain }}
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
                        <div className={styles.expressCancelInner}>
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
                          <Text size="xs" c="dimmed" className={styles.expressPausedText} aria-live="polite">
                            {paused ? t('express_paused') : ''}
                          </Text>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <VisuallyHidden role="status">
                  {t('authenticating_message', { domain, pds })}
                </VisuallyHidden>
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
                />
              ))}
            </Stack>
            <Box className={styles.add}>
              <RegisterForm handleCount={items.length} ledger />
            </Box>
          </>
        )}
      </PassportBook>

      {cancelUrl && (
        <CancelReturnLink href={cancelUrl} label={t('cancel_and_return')} />
      )}
    </Stack>
  );
}
