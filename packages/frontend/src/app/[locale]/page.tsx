import { getTranslations } from 'next-intl/server';
import { IconArrowRight, IconPlus } from '@tabler/icons-react';
import { Link } from '@/i18n/routing';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { contentLocales, createPageMetadata } from '@/lib/seo';
import { ExtensionSection } from '@/components/ExtensionSection';
import { PassportVisual } from '@/components/PassportVisual';
import { ScrollReveal } from '@/components/ScrollReveal';
import { Button } from '@/components/ui/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import styles from './home.module.css';

// Apps that offer "Sign in with atpassport" (also listed on the about page)
const SUPPORTED_APPS = ['skyblur.uk', 'rito.blue'];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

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

// The landing page explains atpassport to everyone; the handle list itself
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

  const arrowClass =
    'size-4.5 transition-transform duration-150 group-hover:translate-x-1 motion-reduce:transition-none';

  const cta = (
    <Button asChild size="lg" className="group w-full sm:w-auto">
      <Link
        href={`/handles${hasHandles ? '' : '?register=1'}`}
        locale={locale}
        prefetch={false}
      >
        {!hasHandles && <IconPlus size={18} strokeWidth={1.75} aria-hidden className="size-4.5" />}
        {hasHandles ? t('open_handles') : t('get_started')}
        {hasHandles && (
          <IconArrowRight size={18} strokeWidth={1.75} aria-hidden className={arrowClass} />
        )}
      </Link>
    </Button>
  );

  // Secondary path to the apps list, shown to both guests and registered visitors
  const directoryLink = (
    <Button asChild variant="outline" size="lg" className="group w-full sm:w-auto">
      <Link href="/directory" locale={locale} prefetch={false}>
        {t('browse_apps')}
        <IconArrowRight size={18} strokeWidth={1.75} aria-hidden className={arrowClass} />
      </Link>
    </Button>
  );

  return (
    <div className="bg-background text-foreground">
      <ScrollReveal />
      <section className="bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 md:py-20">
          <div className="grid gap-12 md:grid-cols-2 md:items-center">
            <div className="flex flex-col gap-4">
              {/* Two phrases that wrap as units, so a word is never split across lines */}
              <h1 className="font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold">
                <span className="inline-block">{t('hero_title_1')}</span>{' '}
                <span className="inline-block">{t('hero_title_2')}</span>
              </h1>
              <p className="text-lg leading-[1.8] text-muted-foreground text-pretty">
                {t('intro')}
              </p>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                {cta}
                {directoryLink}
              </div>
            </div>
            <PassportVisual apps={SUPPORTED_APPS} />
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 pb-12 sm:px-6 md:gap-20 md:pb-20">
        <section aria-labelledby="home-steps" className={styles.reveal} data-reveal>
          <h2
            id="home-steps"
            className="m-0 mb-6 font-heading text-2xl leading-[1.4] font-bold md:mb-8 md:text-[1.75rem]"
          >
            {t('steps_title')}
          </h2>
          <ol
            role="list"
            className={`${styles.steps} m-0 grid list-none gap-6 p-0 md:grid-cols-3`}
          >
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="relative grid grid-cols-[3rem_minmax(0,1fr)] content-start items-start gap-4 after:absolute after:left-6 after:top-12 after:-bottom-6 after:w-px after:bg-primary/35 after:content-[''] last:after:hidden md:grid-cols-1 md:last:after:block md:after:left-12 md:after:-right-6 md:after:top-6 md:after:bottom-auto md:after:h-px md:after:w-auto"
              >
                <span
                  aria-hidden
                  className="grid size-12 place-items-center rounded-lg bg-primary font-mono text-xl font-semibold tabular-nums text-primary-foreground"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <h3 className="m-0 text-lg font-semibold">{step.title}</h3>
                  <p className="m-0 mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className={styles.reveal} data-reveal>
          <ExtensionSection />
        </div>

        <section
          aria-labelledby="home-faq"
          className={`${styles.reveal} grid grid-cols-1 gap-6 lg:grid-cols-[1fr_2fr]`}
          data-reveal
        >
          <div className={styles.faqIntro}>
            <h2 id="home-faq" className="font-heading text-2xl leading-[1.4] font-bold">
              {t('faq_title')}
            </h2>
            <Link
              href="/about"
              locale={aboutLocale}
              prefetch={false}
              className={`mt-3 inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary hover:underline ${FOCUS_RING}`}
            >
              {t('learn_more')}{' '}
              <IconArrowRight size={16} strokeWidth={1.75} aria-hidden className="size-4" />
            </Link>
          </div>
          <Accordion type="single" collapsible className={`${styles.faqList} w-full`}>
            {faqs.map(({ q, a }, index) => (
              <AccordionItem key={q} value={`faq-${index}`} className="border-border">
                <AccordionTrigger>{q}</AccordionTrigger>
                <AccordionContent className="text-sm leading-[1.7] text-muted-foreground">
                  <p>{a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </div>

      <section className="bg-gradient-to-b from-background to-primary/5">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="border-t border-border">
            <div className="mx-auto max-w-3xl py-16 text-center">
              <section aria-labelledby="home-cta" className={styles.reveal} data-reveal>
                <h2
                  id="home-cta"
                  className={`${styles.closingTitle} mb-8 font-heading text-2xl leading-[1.4] font-bold`}
                >
                  {t('cta_title')}
                </h2>
                <div
                  className={`${styles.closingActions} flex flex-col items-center gap-3 sm:flex-row sm:justify-center`}
                >
                  {cta}
                  {directoryLink}
                </div>
              </section>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
