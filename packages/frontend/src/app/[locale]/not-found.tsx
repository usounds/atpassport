import { PassportPage } from '@/components/PassportBook';
import { Button } from '@/components/ui/button';
import { getLocale, getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('Errors');
  // A plain link: a full navigation that works even if the app shell is in a bad state
  const home = `/${await getLocale()}`;

  return (
    <PassportPage variant="refreshed" title={t('not_found_title')}>
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="inline-block rounded-md border-2 border-current px-3 py-1 font-mono text-2xl leading-none font-bold tracking-[0.12em] text-brand-gold-ink dark:text-brand-gold">
          404
        </span>
        <p className="text-base leading-[1.8] [overflow-wrap:anywhere] text-pretty text-foreground">{t('not_found_message')}</p>
        <Button asChild className="mt-2 w-full sm:w-auto">
          <a href={home}>{t('back_home')}</a>
        </Button>
      </div>
    </PassportPage>
  );
}
