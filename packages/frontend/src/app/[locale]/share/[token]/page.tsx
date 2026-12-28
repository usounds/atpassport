'use client';

import { useState, use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert, Button, Stack, Text, Loader } from '@mantine/core';
import { IconAlertCircle, IconCheck } from '@tabler/icons-react';
import { RefreshCw } from 'lucide-react';
import { PassportPage } from '@/components/PassportBook';
import { syncWithToken, checkShareTokenValidity } from '@/lib/actions';

interface PageProps {
  params: Promise<{
    locale: string;
    token: string;
  }>;
}

export default function ShareSyncPage({ params }: PageProps) {
  const { locale, token } = use(params);
  const t = useTranslations('ShareSync');
  const router = useRouter();
  const errors = useTranslations('Errors');
  const home = useTranslations('Home');
  const [error, setError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isValidating, setIsValidating] = useState(true);

  useEffect(() => {
    let active = true;
    async function validate() {
      try {
        const isValid = await checkShareTokenValidity(token);
        if (!active) return;
        if (!isValid) {
          setError('invalid_token');
        }
      } catch (err) {
        console.error('Failed to validate token:', err);
        if (active) {
          setError('connection_error');
        }
      } finally {
        if (active) {
          setIsValidating(false);
        }
      }
    }
    void validate();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSync = async () => {
    setIsSyncing(true);
    setError(null);
    try {
      const result = await syncWithToken(token);
      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.error || 'unknown_error');
        setIsSyncing(false);
      }
    } catch (err) {
      console.error('Sync error:', err);
      setError('connection_error');
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => router.replace(`/${locale}/handles`), 1000);
    return () => clearTimeout(timer);
  }, [success, locale, router]);

  const invalid = error === 'invalid_token';
  const title = isValidating || success ? t('title')
    : invalid ? t('invalidTokenTitle')
    : error ? errors('error_title') : t('confirmTitle');

  return (
    <PassportPage title={title}>
      <Stack align="center" gap="lg">
        {isValidating ? (
          <Loader type="dots" aria-label={t('title')} />
        ) : success ? (
          <Stack align="center" role="status">
            <IconCheck size={36} color="var(--mantine-color-teal-7)" />
            <Text>{t('synced')}</Text>
          </Stack>
        ) : (
          <>
            {error ? (
              <Text role="alert" size="sm" lh={1.8}>
                {invalid ? t('invalidTokenDescription') : errors('error_message')}
              </Text>
            ) : (
              <>
                <Alert color="orange" radius="md" icon={<IconAlertCircle size={20} />} title={t('singleUse')}>
                  <Text size="sm" lh={1.7}>{t('confirmDescription')}</Text>
                </Alert>
                <Button onClick={handleSync} loading={isSyncing} size="md" radius="xl" fullWidth
                  h="auto" py="sm" styles={{ label: { whiteSpace: 'normal' } }}
                  leftSection={<RefreshCw size={18} />}>
                  {t('syncButton')}
                </Button>
              </>
            )}
            {error && !invalid && (
              <Button radius="xl" onClick={() => window.location.reload()}>{errors('retry')}</Button>
            )}
            <Button variant="subtle" radius="xl" onClick={() => router.replace(`/${locale}/handles`)} disabled={isSyncing}>
              {home('open_handles')}
            </Button>
          </>
        )}
      </Stack>
    </PassportPage>
  );
}
