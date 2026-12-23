'use client';

import { useEffect } from 'react';
import { Button, Container, Group, Stack, Text, Title } from '@mantine/core';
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
    <Container size="sm" py={80}>
      <Stack align="center" gap="md" ta="center">
        <Title order={1} fz="h2">{t('error_title')}</Title>
        <Text c="dimmed">{t('error_message')}</Text>
        {error.digest && (
          <Text size="xs" c="dimmed" ff="monospace">ID: {error.digest}</Text>
        )}
        <Group mt="sm">
          <Button onClick={() => retry()}>{t('retry')}</Button>
          <Button component={Link} href="/" variant="light">{t('back_home')}</Button>
        </Group>
      </Stack>
    </Container>
  );
}
