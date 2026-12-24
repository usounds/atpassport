import { Container, Title, Text, Stack, Divider, Group, ThemeIcon, Anchor, VisuallyHidden } from '@mantine/core';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { AssociationList } from '@/components/AssociationList';
import { RegisterForm } from '@/components/RegisterForm';
import { ShareSection } from '@/components/ShareSection';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { contentLocales, createPageMetadata } from '@/lib/seo';
import { ExtensionSection } from '@/components/ExtensionSection';
import { FedCmStatusBadge } from '@/components/FedCmStatusBadge';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });

  return createPageMetadata({
    locale,
    path: '',
    title: t('title'),
    description: t('description'),
  });
}

export default async function HomePage({
  params
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });

  // The handle count decides between the first-visit intro and the handle list
  const uuid = await getSessionUuid();
  let handleCount = 0;
  if (uuid) {
    const associations = await getAssociations(uuid);
    handleCount = associations.length;
  }

  const aboutLocale = contentLocales.includes(locale as (typeof contentLocales)[number]) ? locale : 'en';
  const steps = [
    { title: t('step1_title'), text: t('step1_text') },
    { title: t('step2_title'), text: t('step2_text') },
    { title: t('step3_title'), text: t('step3_text') },
  ];

  if (handleCount === 0) {
    // First visit: explain what @passport does before asking for a handle
    return (
      <Container size="sm" py="xl" style={{ maxWidth: 500 }}>
        <Stack gap="xl">
          <header style={{ textAlign: 'center' }}>
            <Title order={1} size="h3" mb="sm" className="text-pretty">{t('tagline')}</Title>
            <Text size="sm" c="dimmed" className="text-pretty" style={{ lineHeight: 1.7 }}>
              {t('intro')}
            </Text>
          </header>

          <RegisterForm handleCount={handleCount} />

          <section aria-labelledby="home-steps">
            <Title order={2} size="h5" id="home-steps" mb="sm">{t('steps_title')}</Title>
            <Stack gap="sm">
              {steps.map((step, index) => (
                <Group key={step.title} gap="sm" align="flex-start" wrap="nowrap">
                  <ThemeIcon radius="xl" size="md" variant="filled" color="blue.8" aria-hidden>
                    <Text size="sm" fw={700} c="white">{index + 1}</Text>
                  </ThemeIcon>
                  <Stack gap={0}>
                    <Title order={3} size="h6">{step.title}</Title>
                    <Text size="sm" c="dimmed" lh={1.5}>{step.text}</Text>
                  </Stack>
                </Group>
              ))}
            </Stack>
          </section>

          <ExtensionSection />

          <Anchor href={`/${aboutLocale}/about`} size="sm" ta="center" c="var(--mantine-color-anchor)">
            {t('learn_more')}
          </Anchor>

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <FedCmStatusBadge />
          </div>
        </Stack>
      </Container>
    );
  }

  return (
    <Container size="sm" py="xl" style={{ maxWidth: 500 }}>
      <Stack gap="xl">
        <VisuallyHidden><h1>{t('title')}</h1></VisuallyHidden>

        <Divider label={t('registered_handles')} labelPosition="center" />

        <Suspense fallback={<Text ta="center">Loading...</Text>}>
          <AssociationList />
        </Suspense>

        <RegisterForm handleCount={handleCount} />

        <ShareSection handleCount={handleCount} />

        <ExtensionSection />

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: -8 }}>
          <FedCmStatusBadge />
        </div>
      </Stack>
    </Container>
  );
}
