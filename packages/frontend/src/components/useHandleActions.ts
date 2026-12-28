import { useRef, useState } from 'react';
import { notifications } from '@mantine/notifications';
import { useTranslations } from 'next-intl';
import { moveAssociation, refreshAssociation, removeAssociation } from '@/lib/actions';

// Server actions revalidate both lists. Keep showing the saved rows until then.
export function useHandleActions() {
  const t = useTranslations('Home');
  const lock = useRef(false);
  const [pending, setPending] = useState(false);

  async function save(action: () => Promise<boolean>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      if (!await action()) throw new Error('Handle update rejected');
    } catch {
      notifications.show({ color: 'red', message: t('update_failed') });
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return {
    pending,
    handleMove: (did: string, direction: 'up' | 'down') => save(() => moveAssociation(did, direction)),
    handleRefresh: (did: string) => save(() => refreshAssociation(did)),
    handleDelete: (did: string, last: boolean) => save(async () => {
      if (!await removeAssociation(did)) return false;
      if (last) {
        try {
          await (navigator as Navigator & {
            login?: { setStatus: (status: 'logged-out') => Promise<void> };
          }).login?.setStatus('logged-out');
        } catch {
          // The optional browser status API does not affect deletion.
        }
      }
      return true;
    }),
  };
}
