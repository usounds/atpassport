import { Container, Loader, Center } from '@mantine/core';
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
    <div className="lp-hero">
      <Container size={1000} py={{ base: 32, sm: 56 }}>
        <Suspense fallback={<Center><Loader type="dots" /></Center>}>
          <DeveloperPortal locale={locale} categories={categories} />
        </Suspense>
      </Container>
    </div>
  );
}
