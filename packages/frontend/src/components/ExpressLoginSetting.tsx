'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { updateExpressLoginAction } from '@/lib/actions';
import type { ExpressDelay } from '@/lib/callback-redirect';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export interface ExpressHandleOption {
  did: string;
  handle: string;
}

interface ExpressSettingsState {
  enabled: boolean;
  targetDid: string | null;
  delay: ExpressDelay;
}

function matchesSentSettings(
  confirmed: ExpressSettingsState,
  sent: ExpressSettingsState,
): boolean {
  return (
    confirmed.enabled === sent.enabled &&
    confirmed.delay === sent.delay &&
    (sent.targetDid == null || confirmed.targetDid === sent.targetDid)
  );
}

function isExternalConfirmedUpdate(
  sent: ExpressSettingsState | null,
  handles: ExpressHandleOption[],
  knownTargetDids: Array<string | null | undefined> = [],
): boolean {
  // Only treat props as a server-confirmed external update when there is a
  // concrete reason: a target handle we know about no longer exists (e.g.
  // handle deletion), which supersedes the optimistic request even when the
  // request itself targets another handle that still exists.
  // A mere enabled difference is not enough, because stale props from an
  // older OFF request can arrive late after a newer ON request succeeded and
  // must not override the latest confirmed state.
  const candidates = new Set<string>();
  if (sent?.targetDid) candidates.add(sent.targetDid);
  for (const did of knownTargetDids) {
    if (did) candidates.add(did);
  }
  if (candidates.size === 0) return false;
  return Array.from(candidates).some(
    (did) => !handles.some((item) => item.did === did),
  );
}

const toggleItemClassName =
  'h-8 rounded-sm border-0 bg-transparent px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-none';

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
  const [lastSent, setLastSent] = useState<ExpressSettingsState | null>(null);
  const [pendingConfirmed, setPendingConfirmed] = useState<ExpressSettingsState | null>(null);
  const [lastSucceededRequest, setLastSucceededRequest] =
    useState<ExpressSettingsState | null>(null);
  const [confirmedFallback, setConfirmedFallback] =
    useState<ExpressSettingsState | null>(null);

  const inFlightRef = useRef(false);
  const queuedNextRef = useRef<ExpressSettingsState | null>(null);
  const rollbackRef = useRef<ExpressSettingsState | null>(null);
  const pendingConfirmedRef = useRef<ExpressSettingsState | null>(null);

  useEffect(() => {
    pendingConfirmedRef.current = pendingConfirmed;
  }, [pendingConfirmed]);

  useEffect(() => {
    if (!confirmedFallback) return;
    rollbackRef.current = confirmedFallback;
  }, [confirmedFallback]);

  // Always record the latest received props as "last seen", even while saving.
  // Applying stale intermediate props is deferred/discarded, while confirmed
  // server values (e.g. server-complemented targetDid for the final save) are
  // held and applied once the save completes.
  const propsChanged =
    initialEnabled !== prevInitialEnabled ||
    resolvedInitialTargetDid !== prevInitialTargetDid ||
    initialDelay !== prevInitialDelay;

  if (propsChanged) {
    const incoming: ExpressSettingsState = {
      enabled: initialEnabled,
      targetDid: resolvedInitialTargetDid,
      delay: initialDelay,
    };

    if (!saving) {
      if (initialEnabled !== prevInitialEnabled) setEnabled(initialEnabled);
      if (resolvedInitialTargetDid !== prevInitialTargetDid) {
        setTargetDid(resolvedInitialTargetDid);
      }
      if (initialDelay !== prevInitialDelay) setDelay(initialDelay);
    } else {
      const confirmed = lastSent !== null && matchesSentSettings(incoming, lastSent);
      if (confirmed) {
        setPendingConfirmed(incoming);
      }
      // Server-confirmed props for the previous successful request can arrive
      // after a queued request has started. They must not update the UI, but
      // they are the latest confirmed baseline to roll back to if the queued
      // request fails.
      if (
        lastSucceededRequest !== null &&
        matchesSentSettings(incoming, lastSucceededRequest)
      ) {
        setConfirmedFallback(incoming);
      } else if (
        isExternalConfirmedUpdate(lastSent, handles, [
          confirmedFallback?.targetDid,
          prevInitialTargetDid,
        ])
      ) {
        // Server-confirmed updates caused by external changes (for example the
        // target handle being deleted) must not be discarded as stale
        // intermediate props. Keep them so a failed save rolls back to the
        // server-confirmed state instead of the pre-deletion optimistic state.
        setConfirmedFallback(incoming);
      }
    }

    if (initialEnabled !== prevInitialEnabled) {
      setPrevInitialEnabled(initialEnabled);
    }
    if (resolvedInitialTargetDid !== prevInitialTargetDid) {
      setPrevInitialTargetDid(resolvedInitialTargetDid);
    }
    if (initialDelay !== prevInitialDelay) {
      setPrevInitialDelay(initialDelay);
    }
  }

  // Apply the final save's confirmed server values once saving has ended.
  if (!saving && pendingConfirmed) {
    if (pendingConfirmed.enabled !== enabled) setEnabled(pendingConfirmed.enabled);
    if (pendingConfirmed.targetDid !== targetDid) setTargetDid(pendingConfirmed.targetDid);
    if (pendingConfirmed.delay !== delay) setDelay(pendingConfirmed.delay);
    setPendingConfirmed(null);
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
    setPendingConfirmed(null);
    pendingConfirmedRef.current = null;
    setLastSucceededRequest(null);
    setConfirmedFallback(null);
    let current = next;
    let failed = false;

    try {
      while (true) {
        queuedNextRef.current = null;
        setLastSent(current);
        setPendingConfirmed(null);
        pendingConfirmedRef.current = null;
        if (!(await updateExpressLoginAction(current))) {
          throw new Error('Express login update rejected');
        }
        // Prefer the server-confirmed props received for this request so that
        // a later queued failure rolls back to the complemented target rather
        // than the optimistic request payload.
        rollbackRef.current = pendingConfirmedRef.current ?? current;
        setLastSucceededRequest(current);
        if (!queuedNextRef.current) break;
        current = queuedNextRef.current;
      }
    } catch {
      failed = true;
      queuedNextRef.current = null;
      const rollback = rollbackRef.current;
      if (rollback) {
        setEnabled(rollback.enabled);
        setTargetDid(rollback.targetDid);
        setDelay(rollback.delay);
      }
      toast.error(t('update_failed'));
    } finally {
      inFlightRef.current = false;
      if (failed) {
        setPendingConfirmed(null);
        pendingConfirmedRef.current = null;
      }
      setConfirmedFallback(null);
      setLastSucceededRequest(null);
      setLastSent(null);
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
    <div
      data-testid="express-login-setting"
      aria-busy={saving}
      className="flex flex-col gap-3 px-4 py-3"
    >
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={switchId} className="min-w-0 flex-1 cursor-pointer">
          <span id={labelId} className="block text-sm font-medium leading-[1.4]">
            {t('express_login_label')}
          </span>
          <span
            id={descriptionId}
            className="mt-0.5 block text-xs leading-[1.5] text-muted-foreground"
          >
            {t('express_login_description')}
          </span>
        </label>
        <Switch
          id={switchId}
          checked={enabled}
          onCheckedChange={handleToggle}
          aria-labelledby={labelId}
          aria-describedby={descriptionId}
          className="shrink-0"
        />
      </div>

      {enabled && (
        <div className="flex flex-col gap-3 pt-3">
          {handles.length >= 2 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Label htmlFor={targetId} className="shrink-0 text-sm font-medium">
                {t('express_target_label')}
              </Label>
              <Select
                value={effectiveTargetDid ?? ''}
                onValueChange={(value) => {
                  if (value) handleTargetChange(value);
                }}
              >
                <SelectTrigger id={targetId} className="h-9 w-full text-sm sm:w-64">
                  <SelectValue placeholder={t('express_target_label')} />
                </SelectTrigger>
                <SelectContent
                  position="popper"
                  sideOffset={4}
                  style={{
                    maxHeight:
                      'min(18rem, var(--radix-select-content-available-height))',
                  }}
                  className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] rounded-lg"
                >
                  {handles.map((item) => (
                    <SelectItem key={item.did} value={item.did}>
                      @{item.handle}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span id={delayLabelId} className="shrink-0 text-sm font-medium">
              {t('express_delay_label')}
            </span>
            <ToggleGroup
              type="single"
              value={delay}
              aria-labelledby={delayLabelId}
              onValueChange={(value) => {
                if (value) handleDelayChange(value);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-muted p-1"
            >
              <ToggleGroupItem value="normal" className={toggleItemClassName}>
                {delay === 'normal' && (
                  <IconCheck size={14} stroke={1.75} aria-hidden="true" />
                )}
                {t('express_delay_normal')}
              </ToggleGroupItem>
              <ToggleGroupItem value="long" className={toggleItemClassName}>
                {delay === 'long' && (
                  <IconCheck size={14} stroke={1.75} aria-hidden="true" />
                )}
                {t('express_delay_long')}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      )}
    </div>
  );
}
