import { PortalShell } from './PortalShell';
import { PortalLoading } from './PortalLoading';
import { DeveloperPortal } from './DeveloperPortal';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { noIndexMetadata } from '@/lib/seo';
import { getPublicVerifiedDomains } from '@/lib/security';
import { getCategorySlugs } from '@/lib/atstore-category-types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Developers' });

  return {
    title: t('title'),
    description: t('description'),
    ...noIndexMetadata,
  };
}

export default async function DeveloperVerifyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const categories = [...new Set((await getPublicVerifiedDomains()).flatMap(getCategorySlugs))];

  return (
    <PortalShell>
      <Suspense fallback={<PortalLoading />}>
        <DeveloperPortal locale={locale} categories={categories} />
      </Suspense>
    </PortalShell>
  );
}
