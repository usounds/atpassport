import { Checkbox, Group, Loader, Stack, Switch, Text } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EXTERNAL_APP_INFO_SOURCES,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';

type Props = {
  domain: string;
  method: 'file' | 'oauth';
  externalEnabled: boolean;
  selectedSources: ExternalAppInfoSource[];
  disabled?: boolean;
  validationError?: string | null;
  onExternalEnabledChange: (enabled: boolean) => void;
  onSelectedSourcesChange: (sources: ExternalAppInfoSource[]) => void;
  onChecking: (checking: boolean) => void;
};

type SourceErrorState = {
  key: 'app_info_not_found' | 'app_info_lookup_failed' | 'invalid_domain_format' | 'rate_limited';
  source?: 'at-store' | 'TOKIMEKI Atmosphere';
};

function sourceLabel(source: ExternalAppInfoSource): 'at-store' | 'TOKIMEKI Atmosphere' {
  return source === 'tokimeki' ? 'TOKIMEKI Atmosphere' : 'at-store';
}

export function AppInfoSourceSelector({
  domain,
  method,
  externalEnabled,
  selectedSources,
  disabled,
  validationError,
  onExternalEnabledChange,
  onSelectedSourcesChange,
  onChecking,
}: Props) {
  const t = useTranslations('Developers');
  const [checkingMap, setCheckingMap] = useState<Partial<Record<ExternalAppInfoSource, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<ExternalAppInfoSource, SourceErrorState>>>({});
  const requestsRef = useRef<Partial<Record<ExternalAppInfoSource, AbortController>>>({});
  const selectedRef = useRef<ExternalAppInfoSource[]>(selectedSources);

  useEffect(() => {
    selectedRef.current = selectedSources;
  }, [selectedSources]);

  const notifyChecking = useCallback(
    (nextMap: Partial<Record<ExternalAppInfoSource, boolean>>) => {
      onChecking(Object.values(nextMap).some(Boolean));
    },
    [onChecking],
  );

  const abortAll = useCallback(() => {
    for (const source of EXTERNAL_APP_INFO_SOURCES) {
      const controller = requestsRef.current[source];
      if (controller) {
        controller.abort();
        delete requestsRef.current[source];
      }
    }
    setCheckingMap({});
    onChecking(false);
  }, [onChecking]);

  useEffect(() => () => {
    abortAll();
  }, [abortAll]);

  const handleToggleExternal = (checked: boolean) => {
    setErrors({});
    if (!checked) {
      abortAll();
      onSelectedSourcesChange([]);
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
      setCheckingMap((prev) => {
        const next = { ...prev, [source]: false };
        notifyChecking(next);
        return next;
      });
      const nextSources = selectedRef.current.filter((item) => item !== source);
      selectedRef.current = nextSources;
      onSelectedSourcesChange(nextSources);
      return;
    }

    if (requestsRef.current[source]) return;
    const controller = new AbortController();
    requestsRef.current[source] = controller;
    setCheckingMap((prev) => {
      const next = { ...prev, [source]: true };
      notifyChecking(next);
      return next;
    });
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
        setCheckingMap((prev) => {
          const next = { ...prev, [source]: false };
          notifyChecking(next);
          return next;
        });
      }
    }
  };

  const anyChecking = Object.values(checkingMap).some(Boolean);

  return (
    <Stack gap="xs">
      <Switch
        role="switch"
        label={t('app_info_external_toggle')}
        checked={externalEnabled}
        disabled={disabled || anyChecking || !domain.trim()}
        onChange={(event) => handleToggleExternal(event.currentTarget.checked)}
      />
      {externalEnabled && (
        <Stack gap="xs" pl="md">
          {EXTERNAL_APP_INFO_SOURCES.map((source) => {
            const checking = Boolean(checkingMap[source]);
            const errorState = errors[source];
            const errorMessage = errorState
              ? errorState.source
                ? t(errorState.key, { source: errorState.source })
                : t(errorState.key)
              : undefined;
            return (
              <Group key={source} gap="xs" align="flex-start" wrap="nowrap">
                <Checkbox
                  label={sourceLabel(source)}
                  checked={selectedSources.includes(source)}
                  aria-busy={checking}
                  disabled={disabled || checking || !domain.trim()}
                  error={errorMessage}
                  onChange={(event) => void handleToggleSource(source, event.currentTarget.checked)}
                />
                {checking && <Loader size={14} mt={2} />}
              </Group>
            );
          })}
          {validationError && (
            <Text size="xs" c="red" role="alert">
              {validationError}
            </Text>
          )}
        </Stack>
      )}
    </Stack>
  );
}
