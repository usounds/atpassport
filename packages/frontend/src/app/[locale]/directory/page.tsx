import { IconApps, IconExternalLink } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import { getPublicVerifiedDomains } from '@/lib/security';
import { createPageMetadata } from '@/lib/seo';
import DirectoryClient from './DirectoryClient';
import { scheduleAtStoreCategoryRefresh } from '@/lib/atstore-category-cache';
import { normalizeCategorySlugs } from '@/lib/atstore-category-types';
import { normalizeSelectedTags } from './directory-filters';

const PAGE_FRAME = 'box-border mx-auto w-full max-w-[62.5rem] px-4 py-8 sm:px-6 sm:py-14';
const SOURCE_LINK =
  'flex min-h-[92px] min-w-0 items-center justify-between gap-1 rounded-xl border border-border bg-card p-3 text-card-foreground transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:transition-none sm:gap-3 sm:px-5 sm:py-4';

function toArray(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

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
  searchParams?: Promise<{ q?: string | string[]; category?: string | string[]; tag?: string | string[] }>;
}) {
  const { locale } = await params;
  const filters = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Directory' });
  const domains = await getPublicVerifiedDomains();
  scheduleAtStoreCategoryRefresh(domains);
  const initialCategories = normalizeCategorySlugs(toArray(filters?.category));
  const initialTags = normalizeSelectedTags(toArray(filters?.tag));

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background text-foreground">
      <div className={PAGE_FRAME}>
        <header className="mb-6">
          <div className="flex items-center gap-3">
            <span
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-navy text-brand-gold"
              aria-hidden
            >
              <IconApps size={26} strokeWidth={1.75} />
            </span>
            <h1 className="m-0 min-w-0 [overflow-wrap:anywhere] font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold">
              {t('title')}
            </h1>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{t('description')}</p>
        </header>
        <DirectoryClient locale={locale} initialDomains={domains}
          initialQuery={typeof filters?.q === 'string' ? filters.q : ''}
          initialCategories={initialCategories}
          initialTags={initialTags} />
        <section className="mt-7" aria-label={t('directory_sources')}>
          <h2 className="m-0 mb-3 text-sm font-semibold">{t('directory_sources')}</h2>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <a
              href="https://tokimeki.blue/atmosphere"
              className={SOURCE_LINK}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="min-w-0">
                <span className="block min-w-0 text-[clamp(15px,2vw,21px)] leading-[1.25] font-bold [overflow-wrap:anywhere]">
                  {t('source_tokimeki')}
                </span>
                <span className="mt-1.5 block min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  tokimeki.blue/atmosphere
                </span>
              </div>
              <IconExternalLink
                size={20}
                aria-hidden
                className="size-3.5 shrink-0 sm:size-5"
              />
            </a>
            <a
              href="https://atstore.fyi/"
              className={SOURCE_LINK}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="min-w-0">
                <span className="block min-w-0 text-[clamp(15px,2vw,21px)] leading-[1.25] font-bold [overflow-wrap:anywhere]">
                  at-store
                </span>
                <span className="mt-1.5 block min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  atstore.fyi
                </span>
              </div>
              <IconExternalLink
                size={20}
                aria-hidden
                className="size-3.5 shrink-0 sm:size-5"
              />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
