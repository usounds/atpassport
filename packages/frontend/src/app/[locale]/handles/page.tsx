import { Container, Title, Text, Stack } from '@mantine/core';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AssociationList } from '@/components/AssociationList';
import { RegisterForm } from '@/components/RegisterForm';
import { ShareSection } from '@/components/ShareSection';
import { FedCmStatusBadge } from '@/components/FedCmStatusBadge';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';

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

export default async function HandlesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });

  const uuid = await getSessionUuid();
  const handleCount = uuid ? (await getAssociations(uuid)).length : 0;

  return (
    <Container size="sm" py="xl" style={{ maxWidth: 500 }}>
      <Stack gap="xl">
        <header>
          <Title order={1} size="h3" mb={4}>{t('handles_title')}</Title>
          <Text size="sm" c="dimmed">{t('handles_description')}</Text>
        </header>

        <Suspense fallback={<Text ta="center">Loading...</Text>}>
          <AssociationList />
        </Suspense>

        <RegisterForm handleCount={handleCount} />

        <ShareSection handleCount={handleCount} />

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: -8 }}>
          <FedCmStatusBadge />
        </div>
      </Stack>
    </Container>
  );
}
