import { PassportPage } from '@/components/PassportBook';
import { Button, Stack, Text } from '@mantine/core';
import styles from '@/components/AssociationList.module.css';
import { getLocale, getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('Errors');
  // A plain link: Link (a function) cannot be passed to Mantine's client Button from a server component
  const home = `/${await getLocale()}`;

  return (
    <PassportPage title={t('not_found_title')}>
      <Stack align="center" gap="md" ta="center">
        <span className={styles.stamp}>404</span>
        <Text>{t('not_found_message')}</Text>
        <Button radius="xl" component="a" href={home} variant="light" mt="sm">
          {t('back_home')}
        </Button>
      </Stack>
    </PassportPage>
  );
}
