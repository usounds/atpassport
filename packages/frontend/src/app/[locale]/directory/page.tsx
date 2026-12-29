import { Text, Title } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import { getPublicVerifiedDomains } from '@/lib/security';
import { getSessionUuid } from '@/lib/session';
import { getAssociations } from '@/lib/models';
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
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Directory' });
  const domains = await getPublicVerifiedDomains();
  scheduleAtStoreCategoryRefresh(domains);
  const uuid = await getSessionUuid();
  const associations = uuid ? await getAssociations(uuid) : [];
  const initialHandles = associations.map((a) => ({ did: a.did, handle: a.handle }));

  return (
    <div className="lp-hero">
      <div className={styles.catalog}>
        <header className={styles.heading}>
          <Title order={1} size="h2" className="lp-display">{t('title')}</Title>
          <Text size="sm" mt={6}>{t('description')}</Text>
        </header>
        <DirectoryClient
          locale={locale}
          initialDomains={domains}
          initialHandles={initialHandles}
        />
      </div>
    </div>
  );
}
