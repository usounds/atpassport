import { Container, Group, Stack, Title } from '@mantine/core';
import { IconCode, IconExternalLink } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './Portal.module.css';

export function PortalShell({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const t = useTranslations('Developers');
  const nav = useTranslations('Nav');

  return (
    <div className="lp-hero">
      <Container size={1000} py={{ base: 32, sm: 56 }}>
        <Stack gap="lg">
          <Group justify="space-between" gap="sm">
            <Group gap="sm">
              <span className={styles.icon}><IconCode size={26} /></span>
              <Title order={1} size="h2">{t('title')}</Title>
            </Group>
            <Group gap="lg">
              <Link className={styles.link} href={`/${locale}/developers/guide`} prefetch={false}>{nav('guide')}</Link>
              <Link className={styles.link} href={`/${locale}/directory`} prefetch={false}>
                {t('view_directory')} <IconExternalLink size={15} />
              </Link>
            </Group>
          </Group>
          {children}
        </Stack>
      </Container>
    </div>
  );
}
