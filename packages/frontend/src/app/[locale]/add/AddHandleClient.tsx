'use client';

import { Button, Checkbox, Stack, Box, Text } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { initializeSession, registerHandle } from '@/lib/actions';
import { Link, useRouter } from '@/i18n/routing';
import { notifications } from '@mantine/notifications';
import { buildSuccessCallbackUrl, isAllowedCallbackUrl } from '@/lib/callback-url';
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
}) {
  const t = useTranslations('Add');
  const tHome = useTranslations('Home');
  const tAuth = useTranslations('Auth');
  const locale = useLocale();
  const router = useRouter();
  const legalLocale = locale === 'ja' ? 'ja' : 'en';
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (needsConsent && !agreed) return;
    setLoading(true);

    try {
      if (!isAlreadyRegistered) {
        // First-time visitors arriving from an app have no @passport session yet
        await initializeSession();
        const res = await registerHandle(handle);
        if (!res.success) {
          throw new Error(res.error || 'Failed to register');
        }
      }

      if (callback) {
        if (!isAllowedCallbackUrl(callback)) {
          throw new Error('Invalid callback URL');
        }

        const url = new URL(callback);
        notifications.show({
          message: tAuth('authenticating', { domain: url.hostname }),
          loading: true,
          autoClose: false,
          withCloseButton: false,
        });

        window.location.replace(buildSuccessCallbackUrl(callback, { handle, did, pdsUrl }, atpstate));
      } else {
        notifications.show({
          message: t('success', { handle }),
          color: 'green',
        });
        router.replace('/handles');
      }
    } catch (e) {
      console.error('Registration failed:', e);
      notifications.show({
        message: e instanceof Error ? e.message : 'Registration failed',
        color: 'red',
      });
      setLoading(false);
    }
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
    <Stack gap="md">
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
  );
}
