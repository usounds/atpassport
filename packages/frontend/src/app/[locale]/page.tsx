import { Box, Container, Title, Text, Stack, Group, Anchor, Button, SimpleGrid, Accordion, AccordionItem, AccordionControl, AccordionPanel } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import { ShieldCheck, ArrowRight, Plus } from 'lucide-react';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { contentLocales, createPageMetadata } from '@/lib/seo';
import { ExtensionSection } from '@/components/ExtensionSection';
import { PassportVisual } from '@/components/PassportVisual';
import styles from './home.module.css';

// Apps that offer "Sign in with @passport" (also listed on the about page)
const SUPPORTED_APPS = ['skyblur.uk', 'rito.blue'];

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

// The landing page explains @passport to everyone; the handle list itself
// lives on /handles.
export default async function HomePage({
  params
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });

  // Registered visitors get a shortcut to their list instead of the sign-up button
  const uuid = await getSessionUuid();
  const hasHandles = uuid ? (await getAssociations(uuid)).length > 0 : false;

  const aboutLocale = contentLocales.includes(locale as (typeof contentLocales)[number]) ? locale : 'en';
  const steps = [
    { title: t('step1_title'), text: t('step1_text') },
    { title: t('step2_title'), text: t('step2_text') },
    { title: t('step3_title'), text: t('step3_text') },
  ];
  const faqs = [
    { q: t('faq1_q'), a: t('faq1_a') },
    { q: t('faq2_q'), a: t('faq2_a') },
    { q: t('faq3_q'), a: t('faq3_a') },
  ];

  const cta = hasHandles ? (
    <Button component="a" href={`/${locale}/handles`} size="md" radius="xl" rightSection={<ArrowRight size={18} aria-hidden />}>
      {t('open_handles')}
    </Button>
  ) : (
    // ?register=1 opens the registration dialog right away
    <Button component="a" href={`/${locale}/handles?register=1`} size="md" radius="xl" leftSection={<Plus size={18} aria-hidden />}>
      {t('get_started')}
    </Button>
  );

  return (
    <>
      <Box className="lp-hero">
        <Container size="lg" py={{ base: 40, md: 72 }}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing={48} style={{ alignItems: 'center' }}>
            <Stack gap="md">
              {/* Two phrases that wrap as units, so a word is never split across lines */}
              <Title order={1} className="lp-display" style={{ fontSize: 'clamp(1.75rem, 4.6vw, 3rem)', lineHeight: 1.3 }}>
                <span style={{ display: 'inline-block' }}>{t('hero_title_1')}</span>{' '}
                <span style={{ display: 'inline-block' }}>{t('hero_title_2')}</span>
              </Title>
              <Text size="lg" className="text-pretty" style={{ lineHeight: 1.8 }}>
                {t('intro')}
              </Text>
              <Group mt="xs">{cta}</Group>
              <Group gap={6} wrap="nowrap" mt={4}>
                <ShieldCheck size={16} color="var(--mantine-color-teal-7)" aria-hidden style={{ flexShrink: 0 }} />
                <Text size="sm" c="dimmed">{t('hero_note')}</Text>
              </Group>
            </Stack>
            <PassportVisual apps={SUPPORTED_APPS} />
          </SimpleGrid>
        </Container>
      </Box>

      <Container size="lg" className={styles.content}>
        <section aria-labelledby="home-steps">
          <Title order={2} className="lp-display" id="home-steps" ta="center" mb="xl">{t('steps_title')}</Title>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className={styles.stamp} aria-hidden>STEP 0{index + 1}</span>
                <Title order={3} size="h4" mb="xs">{step.title}</Title>
                <Text size="sm" lh={1.85}>{step.text}</Text>
              </li>
            ))}
          </ol>
        </section>

        <ExtensionSection />

        <section aria-labelledby="home-faq" className={styles.faq}>
          <div>
            <Title order={2} className="lp-display" id="home-faq">{t('faq_title')}</Title>
            <Anchor href={`/${aboutLocale}/about`} size="sm" className={styles.more}>
              {t('learn_more')} <ArrowRight size={16} aria-hidden />
            </Anchor>
          </div>
          <Accordion chevronSize={18}>
            {faqs.map(({ q, a }, index) => (
              <AccordionItem key={q} value={`faq-${index}`}>
                <AccordionControl>{q}</AccordionControl>
                <AccordionPanel>
                  <Text size="sm" c="dimmed" lh={1.7}>{a}</Text>
                </AccordionPanel>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </Container>

      <Box className={styles.closing}>
        <Container size="sm" py={64} style={{ textAlign: 'center' }}>
          <section aria-labelledby="home-cta">
            <Title order={2} className="lp-display" id="home-cta" mb="xl">{t('cta_title')}</Title>
            {cta}
          </section>
        </Container>
      </Box>
    </>
  );
}
