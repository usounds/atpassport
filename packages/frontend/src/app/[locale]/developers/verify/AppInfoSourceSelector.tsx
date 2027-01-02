'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from 'cn';
import { IconLoader2 } from '@tabler/icons-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  EXTERNAL_APP_INFO_SOURCES,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';

type Props = {
  domain: string;
  method: 'file' | 'oauth' | 'dns';
  externalEnabled: boolean;
  selectedSources: ExternalAppInfoSource[];
  disabled?: boolean;
  validationError?: string | null;
  onExternalEnabledChange: (enabled: boolean) => void;
  onSelectedSourcesChange: (sources: ExternalAppInfoSource[]) => void;
  onAtStoreOAuthAvailability?: (hasOAuth: boolean) => void;
  onChecking: (checking: boolean) => void;
};

type SourceErrorState = {
  key: 'app_info_not_found' | 'app_info_lookup_failed' | 'invalid_domain_format' | 'rate_limited';
  source?: string;
};

const FIELD_ERROR_CLASS =
  'm-0 text-sm leading-relaxed text-destructive-subtle-foreground [overflow-wrap:anywhere]';

export function AppInfoSourceSelector({
  domain,
  method,
  externalEnabled,
  selectedSources,
  disabled,
  validationError,
  onExternalEnabledChange,
  onSelectedSourcesChange,
  onAtStoreOAuthAvailability,
  onChecking,
}: Props) {
  const t = useTranslations('Developers');
  const baseId = useId();
  const switchId = `${baseId}-external`;
  const switchLabelId = `${baseId}-external-label`;
  const validationErrorId = `${baseId}-validation-error`;
  const hasDomain = domain.trim().length > 0;
  const sourceLabel = (source: ExternalAppInfoSource) => source === 'tokimeki' ? t('source_tokimeki') : 'at-store';
  const [checkingMap, setCheckingMap] = useState<Partial<Record<ExternalAppInfoSource, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<ExternalAppInfoSource, SourceErrorState>>>({});
  const requestsRef = useRef<Partial<Record<ExternalAppInfoSource, AbortController>>>({});
  const selectedRef = useRef<ExternalAppInfoSource[]>(selectedSources);

  useEffect(() => {
    selectedRef.current = selectedSources;
  }, [selectedSources]);

  const anyChecking = Object.values(checkingMap).some(Boolean);

  useEffect(() => {
    onChecking(anyChecking);
  }, [anyChecking, onChecking]);

  const abortAll = useCallback(() => {
    for (const source of EXTERNAL_APP_INFO_SOURCES) {
      const controller = requestsRef.current[source];
      if (controller) {
        controller.abort();
        delete requestsRef.current[source];
      }
    }
    setCheckingMap({});
  }, []);

  useEffect(() => () => {
    abortAll();
    onChecking(false);
  }, [abortAll, onChecking]);

  const handleToggleExternal = (checked: boolean) => {
    setErrors({});
    if (!checked) {
      abortAll();
      onSelectedSourcesChange([]);
      onAtStoreOAuthAvailability?.(false);
    }
    onExternalEnabledChange(checked);
  };

  const handleToggleSource = async (source: ExternalAppInfoSource, checked: boolean) => {
    setErrors((prev) => ({ ...prev, [source]: undefined }));
    if (!checked) {
      const controller = requestsRef.current[source];
      if (controller) {
        controller.abort();
        delete requestsRef.current[source];
      }
      setCheckingMap((prev) => ({ ...prev, [source]: false }));
      const nextSources = selectedRef.current.filter((item) => item !== source);
      selectedRef.current = nextSources;
      onSelectedSourcesChange(nextSources);
      if (source === 'atstore') {
        onAtStoreOAuthAvailability?.(false);
      }
      return;
    }

    if (requestsRef.current[source]) return;
    const controller = new AbortController();
    requestsRef.current[source] = controller;
    setCheckingMap((prev) => ({ ...prev, [source]: true }));
    const timer = setTimeout(() => controller.abort(), 15000);
    const label = sourceLabel(source);
    try {
      const response = await fetch('/api/developers/atstore-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, method, source }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (requestsRef.current[source] !== controller) return;
      if (response.ok && result.found === true) {
        const nextSet = new Set([...selectedRef.current, source]);
        const nextSources = EXTERNAL_APP_INFO_SOURCES.filter((item) => nextSet.has(item));
        selectedRef.current = nextSources;
        onSelectedSourcesChange(nextSources);
        if (source === 'atstore') {
          onAtStoreOAuthAvailability?.(result.hasOAuth === true);
        }
      } else if (response.status === 429) {
        setErrors((prev) => ({ ...prev, [source]: { key: 'rate_limited' } }));
      } else if (response.status === 400) {
        setErrors((prev) => ({ ...prev, [source]: { key: 'invalid_domain_format' } }));
      } else if (response.ok && result.found === false) {
        setErrors((prev) => ({ ...prev, [source]: { key: 'app_info_not_found', source: label } }));
      } else {
        setErrors((prev) => ({ ...prev, [source]: { key: 'app_info_lookup_failed', source: label } }));
      }
    } catch {
      if (requestsRef.current[source] === controller) {
        setErrors((prev) => ({ ...prev, [source]: { key: 'app_info_lookup_failed', source: label } }));
      }
    } finally {
      clearTimeout(timer);
      if (requestsRef.current[source] === controller) {
        delete requestsRef.current[source];
        setCheckingMap((prev) => ({ ...prev, [source]: false }));
      }
    }
  };

  const switchDisabled = Boolean(disabled) || anyChecking || !hasDomain;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="relative flex min-w-0 items-center ps-3.5">
        <Switch
          id={switchId}
          checked={externalEnabled}
          disabled={switchDisabled}
          aria-labelledby={switchLabelId}
          className="relative z-10 shrink-0"
          onCheckedChange={(checked) => {
            handleToggleExternal(checked === true);
          }}
        />
        <Label
          id={switchLabelId}
          htmlFor={switchId}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center py-2.5 pe-3.5 ps-3 text-sm font-medium leading-[1.5] text-foreground [overflow-wrap:anywhere] before:absolute before:inset-0 before:content-[''] peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
        >
          {t('app_info_external_toggle')}
        </Label>
      </div>
      {externalEnabled && (
        <div
          role="group"
          aria-labelledby={switchLabelId}
          aria-describedby={validationError ? validationErrorId : undefined}
          className="flex min-w-0 flex-col gap-2 border-t border-border bg-muted/25 p-3 dark:bg-muted/15"
        >
          {EXTERNAL_APP_INFO_SOURCES.map((source) => {
            const checking = Boolean(checkingMap[source]);
            const errorState = errors[source];
            const errorMessage = errorState
              ? errorState.source
                ? t(errorState.key, { source: errorState.source })
                : t(errorState.key)
              : undefined;
            const checkboxId = `${baseId}-${source}`;
            const errorId = `${baseId}-${source}-error`;
            const checked = selectedSources.includes(source);
            const rowDisabled = Boolean(disabled) || checking || !hasDomain;
            const describedBy = [
              errorMessage ? errorId : undefined,
              validationError ? validationErrorId : undefined,
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <div
                key={source}
                className={cn(
                  'rounded-md border transition-colors duration-150 motion-reduce:transition-none',
                  errorMessage
                    ? 'border-destructive-border bg-destructive-subtle/40'
                    : checked
                      ? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
                      : 'border-border bg-background hover:bg-accent/50',
                )}
              >
                <div className="relative flex min-w-0 items-center ps-3">
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    disabled={rowDisabled}
                    aria-busy={checking || undefined}
                    aria-invalid={errorMessage ? true : undefined}
                    aria-describedby={describedBy || undefined}
                    className="relative z-10 shrink-0"
                    onCheckedChange={(nextChecked) => {
                      void handleToggleSource(source, nextChecked === true);
                    }}
                  />
                  <Label
                    htmlFor={checkboxId}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center py-2.5 pe-3 ps-3 text-sm font-medium leading-[1.5] text-foreground [overflow-wrap:anywhere] before:absolute before:inset-0 before:content-[''] peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                  >
                    {sourceLabel(source)}
                  </Label>
                  {checking ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="relative z-10 inline-flex shrink-0 items-center pe-3"
                    >
                      <IconLoader2
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="animate-spin text-primary motion-reduce:animate-none"
                      />
                      <span className="sr-only">{t('fetching')}</span>
                    </span>
                  ) : null}
                </div>
                {errorMessage ? (
                  <p
                    id={errorId}
                    role="alert"
                    className={cn(FIELD_ERROR_CLASS, 'border-t border-destructive-border/60 px-3 py-2')}
                  >
                    {errorMessage}
                  </p>
                ) : null}
              </div>
            );
          })}
          {validationError ? (
            <p id={validationErrorId} role="alert" className={FIELD_ERROR_CLASS}>
              {validationError}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
