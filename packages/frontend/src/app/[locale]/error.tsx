'use client';

import { useEffect } from 'react';
import { PassportPage } from '@/components/PassportBook';
import { Button, Group, Stack, Text } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('Errors');

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PassportPage title={t('error_title')}>
      <Stack align="center" gap="md" ta="center">
        <Text>{t('error_message')}</Text>
        {error.digest && (
          <Text size="xs" ff="monospace">ID: {error.digest}</Text>
        )}
        <Group mt="sm">
          <Button radius="xl" onClick={() => retry()}>{t('retry')}</Button>
          <Button radius="xl" component={Link} href="/" variant="light">{t('back_home')}</Button>
        </Group>
      </Stack>
    </PassportPage>
  );
}
