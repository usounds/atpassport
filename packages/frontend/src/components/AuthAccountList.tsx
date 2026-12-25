'use client';

import { Plane } from 'lucide-react';
import { Text, Stack, Box, Alert, Center, Avatar, Title } from '@mantine/core';
import { AuthAccountItem } from "./AuthAccountItem";
import { RegisterForm } from "./RegisterForm";
import { CancelReturnLink } from "./CancelReturnLink";
import { useTranslations } from "next-intl";
import { useState, useEffect } from 'react';
import { touchSessionAction } from '@/lib/actions';
import { useHandleActions } from './useHandleActions';
import { type AssociationWithProfile } from '@/lib/models';
import { PassportCard } from './PassportCard';
import visual from './PassportVisual.module.css';
import { PassportBook } from './PassportBook';
import styles from './AssociationList.module.css';
import { IconAlertTriangle, IconUser } from '@tabler/icons-react';
import { useProfileStore } from '@/lib/profile-store';

export function AuthAccountList({
  initialItems,
  callback,
  atpstate,
  domain,
  isVerified = false,
  isLoopback = false,
  cancelUrl = null,
}: {
  initialItems: AssociationWithProfile[];
  callback: string;
  atpstate?: string;
  domain: string;
  isVerified?: boolean;
  isLoopback?: boolean;
  /** Set only for clients that opted in to error callbacks. */
  cancelUrl?: string | null;
}) {
  const t = useTranslations('Auth');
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

  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<AssociationWithProfile | null>(null);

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
    setSelectedItem(item);
    setDepartureDate(new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date()));
  };

  if (departureDate && selectedItem) {
    const pds = normalizePds(selectedItem.pdsUrl);
    return (
      <div>
        <Title order={1} size="h2" ta="center" className="lp-display" style={{ overflowWrap: 'anywhere' }}>
          {t('departure', { domain })}
        </Title>
        <div className={visual.departing}>
          <PassportCard
            name={selectedItem.profile?.displayName || selectedItem.handle}
            handle={selectedItem.handle}
            departure={{ domain, date: departureDate }}
            portrait={<Avatar src={selectedItem.profile?.avatar} className={visual.photo} radius="md" />}
          />
        </div>
        <div className={styles.flight} aria-hidden="true">
          <Plane size={32} className={styles.plane} />
        </div>
        <Box px="lg" pb="lg" ta="center" role="status">
          <Text size="sm" c="dimmed" style={{ lineHeight: 1.6 }}>
            {t('authenticating_message', { domain, pds })}
          </Text>
        </Box>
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
          <Stack align="center" pt="xl" gap="sm">
            <Center className={styles.placeholder}><IconUser size={36} stroke={1.4} aria-hidden /></Center>
            <Text size="sm" ta="center">{t('no_accounts')}</Text>
          </Stack>
        ) : (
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
        )}
        <Box className={items.length ? styles.add : undefined} p={items.length ? undefined : "lg"} ta="center">
          <RegisterForm handleCount={items.length} ledger />
        </Box>
      </PassportBook>

      {cancelUrl && (
        <CancelReturnLink href={cancelUrl} label={t('cancel_and_return')} />
      )}
    </Stack>
  );
}
