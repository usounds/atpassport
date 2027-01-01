'use client';

import { useState, use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconLoader2,
  IconRefresh,
} from '@tabler/icons-react';
import { PassportPage } from '@/components/PassportBook';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { syncWithToken, checkShareTokenValidity } from '@/lib/actions';

interface PageProps {
  params: Promise<{
    locale: string;
    token: string;
  }>;
}

const CONFIRM_DESCRIPTION_ID = 'share-sync-confirm-description';

const PAPER_FOCUS_RING =
  'focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card';

const SYNC_BUTTON_CLASS =
  `h-auto min-h-10 w-full whitespace-normal py-2 text-center [overflow-wrap:anywhere] dark:border-input ${PAPER_FOCUS_RING}`;

const RETRY_BUTTON_CLASS =
  `h-auto min-h-10 w-full whitespace-normal py-2 text-center [overflow-wrap:anywhere] dark:border-input sm:w-auto ${PAPER_FOCUS_RING}`;

const SECONDARY_BUTTON_CLASS =
  `h-auto min-h-10 w-full whitespace-normal py-2 text-center [overflow-wrap:anywhere] sm:w-auto ${PAPER_FOCUS_RING}`;

export default function ShareSyncPage({ params }: PageProps) {
  const { locale, token } = use(params);
  const t = useTranslations('ShareSync');
  const router = useRouter();
  const errors = useTranslations('Errors');
  const home = useTranslations('Home');
  const [error, setError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isValidating, setIsValidating] = useState(true);

  useEffect(() => {
    let active = true;
    async function validate() {
      try {
        const isValid = await checkShareTokenValidity(token);
        if (!active) return;
        if (!isValid) {
          setError('invalid_token');
        }
      } catch (err) {
        console.error('Failed to validate token:', err);
        if (active) {
          setError('connection_error');
        }
      } finally {
        if (active) {
          setIsValidating(false);
        }
      }
    }
    void validate();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSync = async () => {
    setIsSyncing(true);
    setError(null);
    try {
      const result = await syncWithToken(token);
      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.error || 'unknown_error');
        setIsSyncing(false);
      }
    } catch (err) {
      console.error('Sync error:', err);
      setError('connection_error');
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => router.replace(`/${locale}/handles`), 1000);
    return () => clearTimeout(timer);
  }, [success, locale, router]);

  const invalid = error === 'invalid_token';
  const title = isValidating || success ? t('title')
    : invalid ? t('invalidTokenTitle')
    : error ? errors('error_title') : t('confirmTitle');

  return (
    <PassportPage variant="refreshed" title={title}>
      <div className="flex min-w-0 flex-col items-center gap-4">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={
            success
              ? 'flex w-full min-w-0 flex-col items-center gap-3 rounded-lg border border-success-border bg-success-subtle px-4 py-4 text-center text-sm leading-relaxed text-success-subtle-foreground [overflow-wrap:anywhere]'
              : 'sr-only'
          }
        >
          {success ? (
            <>
              <IconCheck
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="size-[18px] shrink-0 text-success"
              />
              <p className="min-w-0 leading-relaxed [overflow-wrap:anywhere]">
                {t('synced')}
              </p>
            </>
          ) : isValidating ? (
            t('title')
          ) : null}
        </div>

        {isValidating ? (
          <IconLoader2
            size={18}
            strokeWidth={1.75}
            aria-hidden="true"
            className="size-[18px] shrink-0 animate-spin text-primary motion-reduce:animate-none"
          />
        ) : success ? null : error ? (
          <>
            <Alert variant="destructive" className="w-full">
              <IconAlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
              <AlertDescription className="min-w-0 text-start text-sm leading-relaxed [overflow-wrap:anywhere]">
                {invalid ? t('invalidTokenDescription') : errors('error_message')}
              </AlertDescription>
            </Alert>
            {invalid ? (
              <Button
                type="button"
                variant="outline"
                className={SECONDARY_BUTTON_CLASS}
                onClick={() => router.replace(`/${locale}/handles`)}
              >
                {home('open_handles')}
              </Button>
            ) : (
              <div className="flex w-full flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="default"
                  className={RETRY_BUTTON_CLASS}
                  onClick={() => window.location.reload()}
                >
                  {errors('retry')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className={SECONDARY_BUTTON_CLASS}
                  onClick={() => router.replace(`/${locale}/handles`)}
                >
                  {home('open_handles')}
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <Alert variant="warning" role="note" className="w-full">
              <IconAlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
              <AlertTitle className="line-clamp-none min-w-0 [overflow-wrap:anywhere]">
                {t('singleUse')}
              </AlertTitle>
              <AlertDescription
                id={CONFIRM_DESCRIPTION_ID}
                className="min-w-0 text-start text-sm leading-relaxed text-warning-subtle-foreground [overflow-wrap:anywhere]"
              >
                {t('confirmDescription')}
              </AlertDescription>
            </Alert>
            <div className="flex w-full flex-col items-center gap-2">
              <Button
                type="button"
                variant="default"
                size="lg"
                className={SYNC_BUTTON_CLASS}
                onClick={handleSync}
                disabled={isSyncing}
                aria-busy={isSyncing || undefined}
                aria-describedby={CONFIRM_DESCRIPTION_ID}
              >
                {isSyncing ? (
                  <IconLoader2
                    size={18}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="size-[18px] shrink-0 animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <IconRefresh
                    size={18}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="size-[18px] shrink-0"
                  />
                )}
                {t('syncButton')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className={SECONDARY_BUTTON_CLASS}
                onClick={() => router.replace(`/${locale}/handles`)}
                disabled={isSyncing}
              >
                {home('open_handles')}
              </Button>
            </div>
          </>
        )}
      </div>
    </PassportPage>
  );
}
