'use client';

import { useState, useEffect } from 'react';
import { Stack } from '@mantine/core';
import styles from './AssociationList.module.css';
import { AssociationItem } from './AssociationItem';
import { touchSessionAction } from '@/lib/actions';
import { useHandleActions } from './useHandleActions';
import { type AssociationWithProfile } from '@/lib/models';
import { useProfileStore } from '@/lib/profile-store';

export function AssociationListClient({ initialItems }: { initialItems: AssociationWithProfile[] }) {
  const [items, setItems] = useState(initialItems);

  // Opening the handle list counts as use (365-day retention)
  useEffect(() => {
    touchSessionAction().catch(() => {});
  }, []);

  useEffect(() => {
    const fetchProfiles = async () => {
      const dids = initialItems.map(item => item.did);
      if (dids.length === 0) return;

      const profilesMap = await useProfileStore.getState().fetchProfiles(dids);
      
      setItems(prev => prev.map(item => ({
        ...item,
        profile: profilesMap[item.did] || item.profile
      })));
    };

    fetchProfiles();
  }, [initialItems]);

  // Props sync with render-phase state update
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems);
  if (initialItems !== prevInitialItems) {
    setItems(initialItems);
    setPrevInitialItems(initialItems);
  }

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
