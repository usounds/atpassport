'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IconAlertTriangle, IconLoader2 } from '@tabler/icons-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { initializeSession, registerHandle } from '@/lib/actions';
import { Link, useRouter } from '@/i18n/routing';
import { isAllowedCallbackUrl } from '@/lib/callback-url';
import { CancelReturnLink } from '@/components/CancelReturnLink';
import { FirstUseNotice } from '@/components/FirstUseNotice';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

const focusRing =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card';

type FocusRequest = 'first-use' | 'warning' | 'register';

export function AddHandleClient({
  handle,
  did,
  pdsUrl,
  callback,
  atpstate,
  isAlreadyRegistered,
  needsConsent,
  cancelUrl = null,
  appOrigin = '',
  isVerified = false,
  isLoopback = false,
  requiresConfirmation = false,
}: {
  handle: string;
  did: string;
  pdsUrl: string;
  callback?: string;
  atpstate?: string;
  isAlreadyRegistered: boolean;
  needsConsent: boolean;
  /** Set only for clients that opted in to error callbacks. */
  cancelUrl?: string | null;
  /** Normalized scheme/host/port shown and verified for first-use consent. */
  appOrigin?: string;
  isVerified?: boolean;
  isLoopback?: boolean;
  requiresConfirmation?: boolean;
}) {
  const t = useTranslations('Add');
  const tHome = useTranslations('Home');
  const tAuth = useTranslations('Auth');
  const locale = useLocale();
  const router = useRouter();
  const legalLocale = locale === 'ja' ? 'ja' : 'en';
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(isAlreadyRegistered);
  const [confirmationRequired, setConfirmationRequired] = useState(requiresConfirmation);
  const [confirmationOrigin, setConfirmationOrigin] = useState(appOrigin);
  const [verificationLost, setVerificationLost] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const submittingRef = useRef(false);
  const pendingFocusRef = useRef<FocusRequest | null>(null);
  const registerButtonRef = useRef<HTMLButtonElement>(null);
  const firstUseGroupRef = useRef<HTMLDivElement>(null);
  const warningRef = useRef<HTMLDivElement>(null);
  const consentId = useId();
  const firstUseDescriptionBaseId = useId();
  const warningBaseId = useId();

  const effectiveVerified = isVerified && !verificationLost;
  const callbackHost = (() => {
    if (!callback) return '';
    try {
      return new URL(callback).hostname;
    } catch {
      return '';
    }
  })();
  const firstUseOrigin = confirmationOrigin || appOrigin || callbackHost;
  const showFirstUse = Boolean(callback && confirmationRequired);
  const showWarning = Boolean(callback && (isLoopback || !effectiveVerified));
  const firstUseNoticeText = tAuth('first_use_notice');
  const warningTitle = isLoopback ? tAuth('loopback_warning_title') : tAuth('unverified_domain_title');
  const warningMessage = isLoopback
    ? tAuth('loopback_warning_message')
    : tAuth('unverified_domain_message', { domain: callbackHost });

  const firstUseNoticeDescriptionId = `${firstUseDescriptionBaseId}-notice`;
  const firstUseOriginDescriptionId = `${firstUseDescriptionBaseId}-origin`;
  const firstUseNoticeIncludesOrigin = firstUseOrigin !== ''
    && firstUseNoticeText.includes(firstUseOrigin);
  const firstUseDescribedBy = firstUseNoticeIncludesOrigin || !firstUseOrigin
    ? firstUseNoticeDescriptionId
    : `${firstUseNoticeDescriptionId} ${firstUseOriginDescriptionId}`;
  const warningTitleId = `${warningBaseId}-title`;
  const warningDescriptionId = `${warningBaseId}-description`;

  useEffect(() => {
    if (loading) return;
    const pending = pendingFocusRef.current;
    if (!pending) return;

    let target: HTMLElement | null = null;
    if (pending === 'first-use') {
      if (!showFirstUse) return;
      target = firstUseGroupRef.current;
    } else if (pending === 'warning') {
      if (!showWarning) return;
      target = warningRef.current;
    } else {
      target = registerButtonRef.current;
    }
    if (!target) return;

    pendingFocusRef.current = null;
    const active = document.activeElement;
    const shouldMoveFocus = !active
      || active === document.body
      || active === document.documentElement
      || active === registerButtonRef.current;

    if (shouldMoveFocus) {
      setStatusAnnouncement('');
      target.focus();
      return;
    }

    if (pending === 'first-use') {
      setStatusAnnouncement(`${tAuth('first_use_title')} ${firstUseOrigin}`);
    } else if (pending === 'warning') {
      setStatusAnnouncement(`${warningTitle} ${warningMessage}`);
    }
  }, [
    loading,
    showFirstUse,
    showWarning,
    firstUseOrigin,
    warningTitle,
    warningMessage,
    tAuth,
  ]);

  const performRegistration = async (confirm = false) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setStatusAnnouncement('');
    setLoading(true);
    try {
      if (!registered) {
        // First-time visitors arriving from an app have no atpassport session yet
        await initializeSession();
        const res = await registerHandle(handle);
        if (!res.success) {
          throw new Error(res.error || 'Failed to register');
        }
        setRegistered(true);
      }

      if (callback) {
        if (!isAllowedCallbackUrl(callback)) {
          throw new Error('Invalid callback URL');
        }

        const response = await fetch('/api/authentication/complete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback,
            atpstate,
            did,
            ...(confirm ? { confirm: true } : {}),
            ...(effectiveVerified ? { verified: true } : {}),
            refreshIdentity: true,
          }),
        });
        if (!response.ok) {
          let code: string | undefined;
          let errorAppOrigin: string | undefined;
          try {
            const errorData = (await response.json()) as { error?: unknown; appOrigin?: unknown };
            if (typeof errorData.error === 'string') code = errorData.error;
            if (typeof errorData.appOrigin === 'string') errorAppOrigin = errorData.appOrigin;
          } catch {
            // Ignore non-JSON error bodies and fall through to the generic failure UI.
          }
          throw Object.assign(new Error('authentication_complete_failed'), {
            code,
            appOrigin: errorAppOrigin,
          });
        }
        const data = (await response.json()) as { redirectUrl?: unknown };
        if (typeof data.redirectUrl !== 'string' || !data.redirectUrl) {
          throw new Error('Invalid redirect URL');
        }

        toast.loading(tAuth('departure', { domain: callbackHost }), {
          duration: Infinity,
          dismissible: false,
          closeButton: false,
        });
        window.location.replace(data.redirectUrl);
      } else {
        toast.success(t('success', { handle }));
        router.replace('/handles');
      }
    } catch (e) {
      const code = e instanceof Error ? (e as Error & { code?: unknown }).code : undefined;
      if (code === 'confirmation_required') {
        const errorOrigin = (e as Error & { appOrigin?: unknown }).appOrigin;
        setConfirmationRequired(true);
        if (typeof errorOrigin === 'string' && errorOrigin) {
          setConfirmationOrigin(errorOrigin);
        }
        pendingFocusRef.current = 'first-use';
        submittingRef.current = false;
        setLoading(false);
        return;
      }
      if (code === 'verification_required') {
        setVerificationLost(true);
        setConfirmationRequired(false);
        pendingFocusRef.current = 'warning';
        submittingRef.current = false;
        setLoading(false);
        return;
      }
      console.error('Registration failed:', e);
      toast.error(e instanceof Error ? e.message : 'Registration failed');
      pendingFocusRef.current = 'register';
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleRegister = () => {
    if (loading) return;
    if (needsConsent && !agreed) return;
    void performRegistration(Boolean(callback && confirmationRequired));
  };

  if (isAlreadyRegistered && !callback) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-center text-sm leading-[1.6] text-muted-foreground">
          {t('already_registered')}
        </p>
        <Button asChild variant="secondary" size="lg" className={cn('w-full', focusRing)}>
          <Link href="/handles">{tHome('open_handles')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <span role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </span>

      {showFirstUse && (
        <div
          ref={firstUseGroupRef}
          role="group"
          tabIndex={-1}
          aria-labelledby="first-use-title"
          aria-describedby={firstUseDescribedBy}
          className={cn('min-w-0 rounded-xl', focusRing)}
        >
          <FirstUseNotice
            title={tAuth('first_use_title')}
            notice={firstUseNoticeText}
            origin={firstUseOrigin}
            embedded
          />
          <span id={firstUseNoticeDescriptionId} className="sr-only">
            {firstUseNoticeText}
          </span>
          {!firstUseNoticeIncludesOrigin && firstUseOrigin && (
            <span id={firstUseOriginDescriptionId} className="sr-only">
              {firstUseOrigin}
            </span>
          )}
        </div>
      )}

      {showWarning && (
        <Alert
          ref={warningRef}
          variant="warning"
          role="group"
          tabIndex={-1}
          aria-labelledby={warningTitleId}
          aria-describedby={warningDescriptionId}
          data-testid="unverified-warning"
          className={cn('min-w-0', focusRing)}
        >
          <IconAlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle
            id={warningTitleId}
            className="line-clamp-none min-w-0 [overflow-wrap:anywhere]"
          >
            {warningTitle}
          </AlertTitle>
          <AlertDescription
            id={warningDescriptionId}
            className="min-w-0 text-sm leading-relaxed text-warning-subtle-foreground [overflow-wrap:anywhere]"
          >
            {warningMessage}
          </AlertDescription>
        </Alert>
      )}

      {needsConsent && (
        <div className="flex items-start gap-3">
          <Checkbox
            id={consentId}
            checked={agreed}
            onCheckedChange={(value) => setAgreed(value === true)}
            required
            className={cn(focusRing, 'mt-0.5')}
          />
          <label
            htmlFor={consentId}
            className="min-w-0 text-sm leading-[1.6] [overflow-wrap:anywhere]"
          >
            {tHome.rich('agree_to_terms', {
              terms: (chunks) => (
                <Link
                  href="/terms"
                  locale={legalLocale}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('rounded-sm text-primary underline underline-offset-4', focusRing)}
                >
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link
                  href="/privacy"
                  locale={legalLocale}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('rounded-sm text-primary underline underline-offset-4', focusRing)}
                >
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>
      )}

      <Button
        ref={registerButtonRef}
        type="button"
        size="lg"
        className={cn('relative h-auto min-h-10 w-full px-4 whitespace-normal', focusRing)}
        onClick={handleRegister}
        disabled={loading || (needsConsent && !agreed)}
        aria-busy={loading || undefined}
      >
        {loading && (
          <IconLoader2
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            className="absolute top-1/2 left-4 -translate-y-1/2 animate-spin motion-reduce:animate-none"
          />
        )}
        {callback ? t('register_and_continue') : t('register_only')}
      </Button>

      {cancelUrl && (
        <CancelReturnLink href={cancelUrl} label={tAuth('cancel_and_return')} disabled={loading} />
      )}
    </div>
  );
}
