'use client';

import { version } from '../../package.json';
import { useLocale, useTranslations } from 'next-intl';
import { FaGithub, FaBluesky } from "react-icons/fa6";

import { Link } from '@/i18n/routing';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const footerLinkClass = `inline-flex min-h-6 items-center rounded-sm text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground hover:underline underline-offset-4 ${focusRing}`;

const socialLinkClass = `inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground ${focusRing}`;

export function Footer() {
  const t = useTranslations('Nav');
  const locale = useLocale();
  const contentLocale = locale === 'ja' ? 'ja' : 'en';

  return (
    <footer className="mt-auto border-t border-border bg-background text-foreground">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <Link href="/terms" locale={contentLocale} prefetch={false} className={footerLinkClass}>
            {t('terms')}
          </Link>
          <Link href="/privacy" locale={contentLocale} prefetch={false} className={footerLinkClass}>
            {t('privacy')}
          </Link>
          <Link
            href={{ pathname: '/', hash: 'extension' }}
            prefetch={false}
            className={footerLinkClass}
          >
            {t('extension')}
          </Link>
          {/* OAuth needs a fresh document with its route-specific connect-src. */}
          <a href={`/${locale}/developers/verify`} className={footerLinkClass}>
            {t('developers')}
          </a>
          <div className="flex items-center gap-1">
            <a
              href="https://github.com/usounds/atpassport"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub"
              className={socialLinkClass}
            >
              <FaGithub size={16} aria-hidden="true" />
            </a>
            <a
              href="https://bsky.app/profile/atpassport.net"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bluesky"
              className={socialLinkClass}
            >
              <FaBluesky size={16} aria-hidden="true" />
            </a>
          </div>
          <span className="text-xs text-muted-foreground">v{version}</span>
        </div>
        <p className="text-xs text-muted-foreground">Developed by usounds.work</p>
      </div>
    </footer>
  );
}
