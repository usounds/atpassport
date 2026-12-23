import { Button, Container, Stack, Text, Title } from '@mantine/core';
import { getLocale, getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('Errors');
  // A plain link: Link (a function) cannot be passed to Mantine's client Button from a server component
  const home = `/${await getLocale()}`;

  return (
    <Container size="sm" py={80}>
      <Stack align="center" gap="md" ta="center">
        <Text fz={64} fw={800} c="dimmed" lh={1}>404</Text>
        <Title order={1} fz="h2">{t('not_found_title')}</Title>
        <Text c="dimmed">{t('not_found_message')}</Text>
        <Button component="a" href={home} variant="light" mt="sm">
          {t('back_home')}
        </Button>
      </Stack>
    </Container>
  );
}
