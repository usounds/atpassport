'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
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
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-start gap-2">
        <Switch
          id={switchId}
          checked={externalEnabled}
          disabled={switchDisabled}
          aria-labelledby={switchLabelId}
          className="mt-0.5 shrink-0 focus-visible:outline-hidden"
          onCheckedChange={(checked) => {
            handleToggleExternal(checked === true);
          }}
        />
        <Label
          id={switchLabelId}
          htmlFor={switchId}
          className="min-w-0 cursor-pointer leading-[1.5] [overflow-wrap:anywhere]"
        >
          {t('app_info_external_toggle')}
        </Label>
      </div>
      {externalEnabled && (
        <div
          role="group"
          aria-labelledby={switchLabelId}
          aria-describedby={validationError ? validationErrorId : undefined}
          className="flex min-w-0 flex-col gap-2 ps-4"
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
            const describedBy = [
              errorMessage ? errorId : undefined,
              validationError ? validationErrorId : undefined,
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <div key={source} className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 items-start gap-2">
                  <Checkbox
                    id={checkboxId}
                    checked={selectedSources.includes(source)}
                    disabled={Boolean(disabled) || checking || !hasDomain}
                    aria-busy={checking || undefined}
                    aria-invalid={errorMessage ? true : undefined}
                    aria-describedby={describedBy || undefined}
                    className="mt-0.5"
                    onCheckedChange={(checked) => {
                      void handleToggleSource(source, checked === true);
                    }}
                  />
                  <Label
                    htmlFor={checkboxId}
                    className="min-w-0 cursor-pointer font-normal leading-[1.5] [overflow-wrap:anywhere]"
                  >
                    {sourceLabel(source)}
                  </Label>
                  {checking ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="mt-0.5 inline-flex shrink-0 items-center"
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
                  <p id={errorId} role="alert" className={FIELD_ERROR_CLASS}>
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
