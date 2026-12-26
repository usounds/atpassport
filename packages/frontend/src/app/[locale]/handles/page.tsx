import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AssociationList } from '@/components/AssociationList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });
  // A personal page: keep it out of search results
  return {
    title: t('handles_title'),
    description: t('handles_description'),
    robots: { index: false, follow: true },
  };
}

export default function HandlesPage() {
  return <AssociationList />;
}
