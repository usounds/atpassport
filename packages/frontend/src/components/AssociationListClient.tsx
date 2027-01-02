'use client';

import { useEffect } from 'react';
import { AssociationItem } from './AssociationItem';
import { touchSessionAction } from '@/lib/actions';
import { useHandleActions } from './useHandleActions';
import { type AssociationWithProfile } from '@/lib/models';
import { useProfileStore } from '@/lib/profile-store';

const FOCUS_RETRY_INTERVAL_MS = 50;
const FOCUS_RETRY_LIMIT = 10;

// Module-scope so focus restoration survives AssociationListClient unmounting
// (e.g. deleting the last handle replaces the list with the empty-state form).
function focusAfterDelete(did: string, index: number, attempt = 0) {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-association-row]'));
  const deletedRow = rows.find(row => row.dataset.associationDid === did);

  if (!deletedRow) {
    if (rows.length > 0) {
      const nextRow = rows[Math.min(index, rows.length - 1)];
      const nextMenuButton = nextRow?.querySelector<HTMLElement>('[data-association-menu]');
      if (nextMenuButton && !nextMenuButton.hasAttribute('disabled')) {
        nextMenuButton.focus();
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

  if (attempt >= FOCUS_RETRY_LIMIT) return;
  window.setTimeout(
    () => focusAfterDelete(did, index, attempt + 1),
    FOCUS_RETRY_INTERVAL_MS
  );
}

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
    <div className="relative z-10 flex flex-col divide-y divide-border bg-brand-paper dark:bg-card">
      {items.map((item, index) => (
        <AssociationItem
          key={item.did}
          item={item}
          disabled={pending}
          onMoveUp={() => handleMove(item.did, 'up')}
          onMoveDown={() => handleMove(item.did, 'down')}
          onDelete={async () => {
            await handleDelete(item.did, items.length === 1);
            window.setTimeout(() => focusAfterDelete(item.did, index), 0);
          }}
          onRefresh={() => handleRefresh(item.did)}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          index={index}
        />
      ))}
    </div>
  );
}
