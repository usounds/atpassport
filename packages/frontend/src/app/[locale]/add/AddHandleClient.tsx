'use client';

import { Alert, Button, Checkbox, Group, Modal, Stack, Box, Text } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { initializeSession, registerHandle } from '@/lib/actions';
import { Link, useRouter } from '@/i18n/routing';
import { notifications } from '@mantine/notifications';
import { isAllowedCallbackUrl } from '@/lib/callback-url';
import { CancelReturnLink } from '@/components/CancelReturnLink';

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
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [verificationLost, setVerificationLost] = useState(false);

  const effectiveVerified = isVerified && !verificationLost;
  const effectiveAppOrigin = confirmationOrigin || appOrigin;
  const callbackHost = (() => {
    if (!callback) return '';
    try {
      return new URL(callback).hostname;
    } catch {
      return '';
    }
  })();

  const performRegistration = async (confirm = false) => {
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

        notifications.show({
          message: tAuth('departure', { domain: callbackHost }),
          loading: true,
          autoClose: false,
          withCloseButton: false,
        });
        window.location.replace(data.redirectUrl);
      } else {
        notifications.show({
          message: t('success', { handle }),
          color: 'green',
        });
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
        setConfirmDialogOpen(false);
        setLoading(false);
        return;
      }
      if (code === 'verification_required') {
        setVerificationLost(true);
        setConfirmationRequired(false);
        setConfirmDialogOpen(false);
        setLoading(false);
        return;
      }
      console.error('Registration failed:', e);
      notifications.show({
        message: e instanceof Error ? e.message : 'Registration failed',
        color: 'red',
      });
      setLoading(false);
    }
  };

  const handleRegister = () => {
    if (needsConsent && !agreed) return;
    if (callback && confirmationRequired) {
      setConfirmDialogOpen(true);
      return;
    }
    void performRegistration(false);
  };

  const confirmAndContinue = () => {
    setConfirmDialogOpen(false);
    void performRegistration(true);
  };

  if (isAlreadyRegistered && !callback) {
    return (
      <Stack gap="md">
        <Text c="dimmed" ta="center" size="sm">
          {t('already_registered')}
        </Text>
        <Button component={Link} href="/handles" variant="light" fullWidth radius="xl">
          {tHome('open_handles')}
        </Button>
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        {callback && confirmationRequired && (
          <Alert color="blue" title={tAuth('first_use_title')} data-testid="first-use-notice">
            <Text size="xs" lh={1.65}>{tAuth('first_use_notice')}</Text>
            <Text size="xs" fw={700} lh={1.65} dir="ltr">{effectiveAppOrigin || callbackHost}</Text>
          </Alert>
        )}

        {callback && (isLoopback || !effectiveVerified) && (
          <Alert
            color="orange"
            title={isLoopback ? tAuth('loopback_warning_title') : tAuth('unverified_domain_title')}
            data-testid="unverified-warning"
          >
            <Text size="xs" lh={1.65}>
              {isLoopback
                ? tAuth('loopback_warning_message')
                : tAuth('unverified_domain_message', { domain: callbackHost })}
            </Text>
          </Alert>
        )}

        {needsConsent && (
          <Box>
            <Checkbox
              checked={agreed}
              onChange={(e) => setAgreed(e.currentTarget.checked)}
              label={tHome.rich('agree_to_terms', {
                terms: (chunks) => (
                  <Link href="/terms" locale={legalLocale} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--mantine-color-anchor)' }}>
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link href="/privacy" locale={legalLocale} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--mantine-color-anchor)' }}>
                    {chunks}
                  </Link>
                ),
              })}
              size="sm"
            />
          </Box>
        )}

        <Button
          onClick={handleRegister}
          loading={loading}
          disabled={needsConsent && !agreed}
          fullWidth
          radius="xl"
        >
          {callback ? t('register_and_continue') : t('register_only')}
        </Button>

        {cancelUrl && (
          <CancelReturnLink href={cancelUrl} label={tAuth('cancel_and_return')} disabled={loading} />
        )}
      </Stack>

      <Modal
        opened={confirmDialogOpen}
        onClose={() => setConfirmDialogOpen(false)}
        title={tAuth('first_use_title')}
        centered
        closeOnClickOutside={false}
      >
        <Stack gap="md">
          <Text size="sm" lh={1.65}>{tAuth('first_use_message')}</Text>
          <Box>
            <Text size="xs" c="dimmed">{tAuth('first_use_origin')}</Text>
            <Text fw={700} dir="ltr" style={{ overflowWrap: 'anywhere' }}>{effectiveAppOrigin || callbackHost}</Text>
          </Box>
          <Text size="sm" lh={1.65}>
            {tAuth('first_use_account', { handle: `@${handle}` })}
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setConfirmDialogOpen(false)}>
              {tAuth('cancel')}
            </Button>
            <Button onClick={confirmAndContinue} loading={loading}>
              {tAuth('confirm_and_continue')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
