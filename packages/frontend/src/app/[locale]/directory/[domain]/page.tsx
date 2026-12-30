import { Container } from '@mantine/core';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { getTranslations } from 'next-intl/server';
import { getVerifiedDomainFromDb } from '@/lib/security';
import { createPageMetadata, noIndexMetadata } from '@/lib/seo';
import { resolveLocalizedCardText } from '@/lib/directory-display';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';
import DirectoryClient from '../DirectoryClient';
import styles from '../Directory.module.css';

export const dynamic = 'force-dynamic';

type DetailPageProps = { params: Promise<{ locale: string; domain: string }> };

const getPublicApp = cache(async (domain: string) => {
  const app = await getVerifiedDomainFromDb(domain, true);
  return app?.isPublic === 'true' && app.status === 'approved' ? app : null;
});

export async function generateMetadata({ params }: DetailPageProps) {
  const { locale, domain } = await params;
  const app = await getPublicApp(domain.toLowerCase());
  if (!app) return noIndexMetadata;

  const t = await getTranslations({ locale, namespace: 'Directory' });
  const { title, description, fullDescription } = resolveLocalizedCardText(app, locale);
  return createPageMetadata({
    locale,
    path: `/directory/${encodeURIComponent(app.domain)}`,
    title,
    description: (description || fullDescription || t('description')).slice(0, 200),
  });
}

export default async function DirectoryDetailPage({ params }: DetailPageProps) {
  const { locale, domain } = await params;
  const app = await getPublicApp(domain.toLowerCase());
  if (!app) notFound();
  if (domain !== app.domain) permanentRedirect(`/${locale}/directory/${encodeURIComponent(app.domain)}`);
  scheduleAtStoreCategoryRefresh([app]);

  return (
    <div className="lp-hero">
      <Container size={1000} py={{ base: 32, sm: 56 }} className={styles.catalog}>
        <DirectoryClient locale={locale} initialDomains={[app]} detail />
      </Container>
    </div>
  );
}
