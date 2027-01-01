'use client';

import { useEffect } from 'react';
import { PassportPage } from '@/components/PassportBook';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('Errors');

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PassportPage variant="refreshed" title={t('error_title')}>
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="text-base leading-[1.8] [overflow-wrap:anywhere] text-pretty text-foreground">{t('error_message')}</p>
        {error.digest && (
          <p className="font-mono text-xs leading-[1.5] text-muted-foreground">ID: {error.digest}</p>
        )}
        <div className="mt-2 flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center">
          <Button className="w-full sm:w-auto" onClick={() => retry()}>{t('retry')}</Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/">{t('back_home')}</Link>
          </Button>
        </div>
      </div>
    </PassportPage>
  );
}
