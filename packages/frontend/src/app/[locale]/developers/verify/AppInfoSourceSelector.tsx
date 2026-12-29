import { Group, Input, Loader, SegmentedControl } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { AppInfoSource } from '@/lib/app-info-source';

type Props = {
  domain: string;
  method: 'file' | 'oauth';
  value: AppInfoSource;
  disabled?: boolean;
  onChange: (source: AppInfoSource) => void;
  onChecking: (checking: boolean) => void;
};

type ErrorState = {
  key: 'app_info_not_found' | 'app_info_lookup_failed' | 'invalid_domain_format' | 'rate_limited';
  source?: 'at-store' | 'TOKIMEKI Atmosphere';
};

function sourceLabel(source: 'atstore' | 'tokimeki'): 'at-store' | 'TOKIMEKI Atmosphere' {
  return source === 'tokimeki' ? 'TOKIMEKI Atmosphere' : 'at-store';
}

export function AppInfoSourceSelector({ domain, method, value, disabled, onChange, onChecking }: Props) {
  const t = useTranslations('Developers');
  const [error, setError] = useState<ErrorState>();
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
    onChecking(false);
  }, [onChecking]);

  const handleSelect = async (next: string) => {
    const nextSource = next as AppInfoSource;
    if (nextSource === value || request.current) return;
    setError(undefined);
    if (nextSource === 'manual') {
      onChange('manual');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    onChecking(true);
    const timer = setTimeout(() => controller.abort(), 15000);
    const label = sourceLabel(nextSource);
    try {
      const response = await fetch('/api/developers/atstore-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, method, source: nextSource }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (request.current !== controller) return;
      if (response.ok && result.found === true) {
        onChange(nextSource);
      } else if (response.status === 429) {
        setError({ key: 'rate_limited' });
      } else if (response.status === 400) {
        setError({ key: 'invalid_domain_format' });
      } else if (response.ok && result.found === false) {
        setError({ key: 'app_info_not_found', source: label });
      } else {
        setError({ key: 'app_info_lookup_failed', source: label });
      }
    } catch {
      if (request.current === controller) {
        setError({ key: 'app_info_lookup_failed', source: label });
      }
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setChecking(false);
        onChecking(false);
      }
    }
  };

  const errorMessage = error
    ? error.source
      ? t(error.key, { source: error.source })
      : t(error.key)
    : undefined;

  return (
    <Input.Wrapper
      label={t('app_info_source_label')}
      error={errorMessage}
    >
      <Group gap="xs" wrap="nowrap" mt={4}>
        <SegmentedControl
          aria-label={t('app_info_source_label')}
          aria-busy={checking}
          size="xs"
          value={value}
          disabled={disabled || checking || !domain.trim()}
          onChange={(next) => void handleSelect(next)}
          data={[
            { value: 'manual', label: t('app_info_source_manual') },
            { value: 'atstore', label: 'at-store' },
            { value: 'tokimeki', label: 'TOKIMEKI Atmosphere' },
          ]}
        />
        {checking && <Loader size={14} />}
      </Group>
    </Input.Wrapper>
  );
}
