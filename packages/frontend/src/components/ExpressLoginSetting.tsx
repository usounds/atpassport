'use client';

import { useId, useRef, useState } from 'react';
import { Box, Group, Switch, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslations } from 'next-intl';
import { updateExpressLoginAction } from '@/lib/actions';
import styles from './AssociationList.module.css';

/**
 * Toggle on the handle ledger allowing users with a single handle to skip
 * the selection screen when signing in to a verified app.
 */
export function ExpressLoginSetting({ initialEnabled }: { initialEnabled: boolean }) {
  const t = useTranslations('Home');
  const switchId = useId();
  const labelId = useId();
  const descriptionId = useId();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [prevInitialEnabled, setPrevInitialEnabled] = useState(initialEnabled);
  const lock = useRef(false);

  if (initialEnabled !== prevInitialEnabled) {
    setEnabled(initialEnabled);
    setPrevInitialEnabled(initialEnabled);
  }

  const handleToggle = async (next: boolean) => {
    if (lock.current) return;
    lock.current = true;
    const previous = enabled;
    setEnabled(next);

    try {
      if (!(await updateExpressLoginAction(next))) {
        throw new Error('Express login update rejected');
      }
    } catch {
      setEnabled(previous);
      notifications.show({ color: 'red', message: t('update_failed') });
    } finally {
      lock.current = false;
    }
  };

  return (
    <Box className={styles.expressSetting}>
      <Group justify="space-between" align="center" gap="md" wrap="nowrap">
        <Box component="label" htmlFor={switchId} style={{ cursor: 'pointer', flex: 1, minWidth: 0 }}>
          <Text id={labelId} size="sm" fw={500}>{t('express_login_label')}</Text>
          <Text id={descriptionId} size="xs" c="dimmed">{t('express_login_description')}</Text>
        </Box>
        <Switch
          id={switchId}
          checked={enabled}
          onChange={(event) => handleToggle(event.currentTarget.checked)}
          aria-labelledby={labelId}
          aria-describedby={descriptionId}
        />
      </Group>
    </Box>
  );
}
