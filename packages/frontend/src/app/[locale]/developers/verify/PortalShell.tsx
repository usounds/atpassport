import { IconCode, IconExternalLink } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';

const PAGE_FRAME =
  'box-border mx-auto w-full max-w-[62.5rem] px-4 py-8 sm:px-6 sm:py-14';

const HEADER_LINK =
  'inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-primary no-underline hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function PortalShell({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const t = useTranslations('Developers');
  const nav = useTranslations('Nav');

  return (
    <div className="flex-1 bg-background text-foreground">
      <div className={PAGE_FRAME}>
        <div className="flex flex-col gap-6">
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-navy text-brand-gold"
              >
                <IconCode size={26} strokeWidth={1.75} />
              </span>
              <h1 className="m-0 min-w-0 [overflow-wrap:anywhere] font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold">
                {t('title')}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link
                className={HEADER_LINK}
                href={`/${locale}/developers/guide`}
                prefetch={false}
              >
                {nav('guide')}
              </Link>
              <Link
                className={HEADER_LINK}
                href={`/${locale}/directory`}
                prefetch={false}
              >
                {t('view_directory')}
                <IconExternalLink
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
              </Link>
            </div>
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
