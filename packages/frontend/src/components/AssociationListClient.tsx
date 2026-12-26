'use client';

import { useEffect } from 'react';
import { Stack } from '@mantine/core';
import styles from './AssociationList.module.css';
import { AssociationItem } from './AssociationItem';
import { touchSessionAction } from '@/lib/actions';
import { useHandleActions } from './useHandleActions';
import { type AssociationWithProfile } from '@/lib/models';
import { useProfileStore } from '@/lib/profile-store';

export function AssociationListClient({ initialItems }: { initialItems: AssociationWithProfile[] }) {
  const profiles = useProfileStore(state => state.profiles);
  const items = initialItems.map(item => ({
    ...item,
    profile: item.profile ?? profiles[item.did] ?? null,
  }));

  // Opening the handle list counts as use (365-day retention)
  useEffect(() => {
    touchSessionAction().catch(() => {});
  }, []);

  const didKey = initialItems.filter(item => !item.profile).map(item => item.did).join(',');

  useEffect(() => {
    if (!didKey) return;
    void useProfileStore.getState().fetchProfiles(didKey.split(',')).catch(() => {});
  }, [didKey]);

  const { pending, handleMove, handleRefresh, handleDelete } = useHandleActions();

  return (
    <Stack gap={0} className={styles.rows}>
      {items.map((item, index) => (
        <AssociationItem 
          key={item.did} 
          item={item}
          disabled={pending}
          onMoveUp={() => handleMove(item.did, 'up')}
          onMoveDown={() => handleMove(item.did, 'down')}
          onDelete={() => handleDelete(item.did, items.length === 1)}
          onRefresh={() => handleRefresh(item.did)}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          index={index}
        />
      ))}
    </Stack>
  );
}
