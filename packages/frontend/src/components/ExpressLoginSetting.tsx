'use client';

import { useId, useRef, useState } from 'react';
import { Box, Group, SegmentedControl, Select, Switch, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslations } from 'next-intl';
import { updateExpressLoginAction } from '@/lib/actions';
import type { ExpressDelay } from '@/lib/callback-redirect';
import styles from './AssociationList.module.css';

export interface ExpressHandleOption {
  did: string;
  handle: string;
}

interface ExpressSettingsState {
  enabled: boolean;
  targetDid: string | null;
  delay: ExpressDelay;
}

/**
 * Settings row on the handle ledger allowing users to toggle Express Pass,
 * choose a target handle when multiple handles exist, and select the
 * auto-redirect grace period.
 */
export function ExpressLoginSetting({
  initialEnabled,
  initialTargetDid = null,
  initialDelay = 'normal',
  handles = [],
}: {
  initialEnabled: boolean;
  initialTargetDid?: string | null;
  initialDelay?: ExpressDelay;
  handles?: ExpressHandleOption[];
}) {
  const t = useTranslations('Home');
  const switchId = useId();
  const labelId = useId();
  const descriptionId = useId();
  const targetId = useId();
  const delayLabelId = useId();

  const resolvedInitialTargetDid =
    initialTargetDid && handles.some((item) => item.did === initialTargetDid)
      ? initialTargetDid
      : (handles.length === 1 ? handles[0].did : null);

  const [enabled, setEnabled] = useState(initialEnabled);
  const [prevInitialEnabled, setPrevInitialEnabled] = useState(initialEnabled);
  const [targetDid, setTargetDid] = useState<string | null>(resolvedInitialTargetDid);
  const [prevInitialTargetDid, setPrevInitialTargetDid] = useState<string | null>(resolvedInitialTargetDid);
  const [delay, setDelay] = useState<ExpressDelay>(initialDelay);
  const [prevInitialDelay, setPrevInitialDelay] = useState<ExpressDelay>(initialDelay);
  const [saving, setSaving] = useState(false);

  const inFlightRef = useRef(false);
  const queuedNextRef = useRef<ExpressSettingsState | null>(null);
  const rollbackRef = useRef<ExpressSettingsState | null>(null);

  if (!saving) {
    if (initialEnabled !== prevInitialEnabled) {
      setEnabled(initialEnabled);
      setPrevInitialEnabled(initialEnabled);
    }
    if (resolvedInitialTargetDid !== prevInitialTargetDid) {
      setTargetDid(resolvedInitialTargetDid);
      setPrevInitialTargetDid(resolvedInitialTargetDid);
    }
    if (initialDelay !== prevInitialDelay) {
      setDelay(initialDelay);
      setPrevInitialDelay(initialDelay);
    }
  }

  const effectiveTargetDid =
    targetDid && handles.some((item) => item.did === targetDid)
      ? targetDid
      : (handles.length === 1 ? handles[0].did : null);

  const persistSettings = async (next: ExpressSettingsState) => {
    setEnabled(next.enabled);
    setTargetDid(next.targetDid);
    setDelay(next.delay);

    if (inFlightRef.current) {
      queuedNextRef.current = next;
      return;
    }

    rollbackRef.current = { enabled, targetDid: effectiveTargetDid, delay };
    inFlightRef.current = true;
    setSaving(true);
    let current = next;

    try {
      while (true) {
        queuedNextRef.current = null;
        if (!(await updateExpressLoginAction(current))) {
          throw new Error('Express login update rejected');
        }
        rollbackRef.current = current;
        if (!queuedNextRef.current) break;
        current = queuedNextRef.current;
      }
    } catch {
      queuedNextRef.current = null;
      const rollback = rollbackRef.current;
      if (rollback) {
        setEnabled(rollback.enabled);
        setTargetDid(rollback.targetDid);
        setDelay(rollback.delay);
      }
      notifications.show({ color: 'red', message: t('update_failed') });
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  const handleToggle = (nextEnabled: boolean) => {
    void persistSettings({
      enabled: nextEnabled,
      targetDid: effectiveTargetDid ?? handles[0]?.did ?? null,
      delay,
    });
  };

  const handleTargetChange = (nextDid: string | null) => {
    if (!nextDid || nextDid === effectiveTargetDid) return;
    void persistSettings({
      enabled,
      targetDid: nextDid,
      delay,
    });
  };

  const handleDelayChange = (value: string) => {
    const nextDelay: ExpressDelay = value === 'long' ? 'long' : 'normal';
    if (nextDelay === delay) return;
    void persistSettings({
      enabled,
      targetDid: effectiveTargetDid,
      delay: nextDelay,
    });
  };

  return (
    <Box
      className={styles.expressSetting}
      data-testid="express-login-setting"
      aria-busy={saving}
    >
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

      {enabled && (
        <div className={styles.expressOptions}>
          {handles.length >= 2 && (
            <div className={styles.expressOptionRow}>
              <Text
                component="label"
                htmlFor={targetId}
                size="xs"
                fw={500}
                className={styles.expressOptionLabel}
              >
                {t('express_target_label')}
              </Text>
              <Select
                id={targetId}
                size="xs"
                radius="md"
                allowDeselect={false}
                checkIconPosition="right"
                placeholder={t('express_target_label')}
                value={effectiveTargetDid}
                onChange={handleTargetChange}
                className={styles.expressSelect}
                data={handles.map((item) => ({
                  value: item.did,
                  label: `@${item.handle}`,
                }))}
              />
            </div>
          )}

          <div className={styles.expressOptionRow}>
            <Text id={delayLabelId} size="xs" fw={500} className={styles.expressOptionLabel}>
              {t('express_delay_label')}
            </Text>
            <SegmentedControl
              size="xs"
              radius="md"
              aria-labelledby={delayLabelId}
              value={delay}
              onChange={handleDelayChange}
              data={[
                { value: 'normal', label: t('express_delay_normal') },
                { value: 'long', label: t('express_delay_long') },
              ]}
            />
          </div>
        </div>
      )}
    </Box>
  );
}
