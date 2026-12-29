import { Loader, Switch } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

type Props = {
  domain: string;
  method: 'file' | 'oauth';
  checked: boolean;
  disabled?: boolean;
  onChange: (linked: boolean) => void;
  onChecking: (checking: boolean) => void;
};

export function AtStoreSwitch({ domain, method, checked, disabled, onChange, onChecking }: Props) {
  const t = useTranslations('Developers');
  const [error, setError] = useState<'atstore_not_found' | 'atstore_lookup_failed' | 'invalid_domain_format' | 'rate_limited'>();
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
    onChecking(false);
  }, [onChecking]);

  const toggle = async () => {
    if (request.current) return;
    setError(undefined);
    if (checked) {
      onChange(false);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    onChecking(true);
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/developers/atstore-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, method }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (request.current !== controller) return;
      if (response.ok && result.found === true) onChange(true);
      else if (response.status === 429) setError('rate_limited');
      else if (response.status === 400) setError('invalid_domain_format');
      else setError(response.ok && result.found === false ? 'atstore_not_found' : 'atstore_lookup_failed');
    } catch {
      if (request.current === controller) setError('atstore_lookup_failed');
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setChecking(false);
        onChecking(false);
      }
    }
  };

  return (
    <Switch role="switch" label={t('atstore_link')} checked={checked}
      aria-busy={checking} disabled={disabled || checking || !domain.trim()}
      thumbIcon={checking ? <Loader size={10} /> : undefined}
      error={error && t(error)} onChange={() => void toggle()} />
  );
}
