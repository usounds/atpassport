'use client';

import { Plane } from 'lucide-react';
import { Text, Stack, Box, Alert, Center, Avatar, Title } from '@mantine/core';
import { AuthAccountItem } from "./AuthAccountItem";
import { RegisterForm } from "./RegisterForm";
import { CancelReturnLink } from "./CancelReturnLink";
import { useTranslations } from "next-intl";
import { useState, useEffect } from 'react';
import { refreshAssociation, removeAssociation, moveAssociation, touchSessionAction } from '@/lib/actions';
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
  const [items, setItems] = useState(initialItems);
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems);

  // Sync state with prop if initialItems changes during render
  if (initialItems !== prevInitialItems) {
    setPrevInitialItems(initialItems);
    setItems(initialItems.map(initialItem => {
      const existing = items.find(p => p.did === initialItem.did);
      return {
        ...initialItem,
        profile: existing?.profile || initialItem.profile
      };
    }));
  }

  const hasItems = initialItems.length > 0;
  // Signing in to an app counts as use (365-day retention)
  useEffect(() => {
    if (hasItems) touchSessionAction().catch(() => {});
  }, [hasItems]);

  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<AssociationWithProfile | null>(null);

  useEffect(() => {
    const fetchProfiles = async () => {
      // Find DIDs that don't have a profile in the current items
      const didsToFetch = items
        .filter(item => !item.profile)
        .map(item => item.did);

      if (didsToFetch.length === 0) return;

      const profilesMap = await useProfileStore.getState().fetchProfiles(didsToFetch);

      setItems(prev => prev.map(item => {
        const fetchedProfile = profilesMap[item.did];
        if (fetchedProfile) {
          return { ...item, profile: fetchedProfile };
        }
        return item;
      }));
    };

    fetchProfiles();
  }, [items]); // Run whenever items change to catch missing profiles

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

  const handleRefresh = async (did: string) => {
    await refreshAssociation(did);
  };

  const handleSelect = (item: AssociationWithProfile) => {
    setSelectedItem(item);
    setDepartureDate(new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date()));
  };

  const handleDelete = async (did: string) => {
    const hasRemainingAccount = items.some(item => item.did !== did);
    setItems(prev => prev.filter(item => item.did !== did));
    await removeAssociation(did);
    if (!hasRemainingAccount) {
      try {
        await (navigator as Navigator & {
          login?: { setStatus: (status: 'logged-in' | 'logged-out') => Promise<void> };
        }).login?.setStatus('logged-out');
      } catch {
        // Login Status API is optional and does not affect removal success.
      }
    }
  };

  const handleMove = async (did: string, direction: 'up' | 'down') => {
    const index = items.findIndex(item => item.did === did);
    if (index === -1) return;

    const newItems = [...items];
    if (direction === 'up' && index > 0) {
      [newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]];
    } else if (direction === 'down' && index < items.length - 1) {
      [newItems[index + 1], newItems[index]] = [newItems[index], newItems[index + 1]];
    } else {
      return;
    }

    setItems(newItems);
    await moveAssociation(did, direction);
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
                onDelete={() => handleDelete(item.did)}
                onMoveUp={() => handleMove(item.did, 'up')}
                onMoveDown={() => handleMove(item.did, 'down')}
                isFirst={index === 0}
                isLast={index === items.length - 1}
                disabled={!!departureDate}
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
