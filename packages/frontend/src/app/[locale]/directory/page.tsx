import { Container, Group, Text, Title } from '@mantine/core';
import { IconApps, IconExternalLink } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import { getPublicVerifiedDomains } from '@/lib/security';
import { createPageMetadata } from '@/lib/seo';
import styles from './Directory.module.css';
import DirectoryClient from './DirectoryClient';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Directory' });

  return createPageMetadata({
    locale,
    path: '/directory',
    title: t('title'),
    description: t('description'),
  });
}

export default async function DirectoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ q?: string | string[]; category?: string | string[] }>;
}) {
  const { locale } = await params;
  const filters = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Directory' });
  const domains = await getPublicVerifiedDomains();
  scheduleAtStoreCategoryRefresh(domains);

  return (
    <div className="lp-hero">
      <Container size={1000} py={{ base: 32, sm: 56 }} className={styles.catalog}>
        <header className={styles.heading}>
          <Group gap="sm">
            <span className={styles.headingIcon} aria-hidden><IconApps size={26} /></span>
            <Title order={1} size="h2">{t('title')}</Title>
          </Group>
          <Text size="sm" c="dimmed" mt="sm">{t('description')}</Text>
        </header>
        <DirectoryClient locale={locale} initialDomains={domains}
          initialQuery={typeof filters?.q === 'string' ? filters.q : ''}
          initialCategory={typeof filters?.category === 'string' ? filters.category : 'all'} />
        <section className={styles.sourceSection} aria-label={t('directory_sources')}>
          <Text size="sm" fw={600} mb="sm">{t('directory_sources')}</Text>
          <div className={styles.sourceBanners}>
            <a href="https://tokimeki.blue/atmosphere" className={styles.tokimekiBanner} target="_blank" rel="noopener noreferrer">
              <div>
                <span className={styles.bannerName}>{t('source_tokimeki')}</span>
                <span className={styles.bannerDomain}>tokimeki.blue/atmosphere</span>
              </div>
              <IconExternalLink size={20} aria-hidden />
            </a>
            <a href="https://atstore.fyi/" className={styles.atstoreBanner} target="_blank" rel="noopener noreferrer">
              <div>
                <span className={styles.bannerName}>at-store</span>
                <span className={styles.bannerDomain}>atstore.fyi</span>
              </div>
              <IconExternalLink size={20} aria-hidden />
            </a>
          </div>
        </section>
      </Container>
    </div>
  );
}
