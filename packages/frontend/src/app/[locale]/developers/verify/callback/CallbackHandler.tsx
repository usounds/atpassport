'use client';

import { Stack, Text, Loader, Center } from '@mantine/core';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { initOAuth } from '@/lib/oauth';
import {
  resetDeveloperPortalStore,
  warmDeveloperSession,
} from '@/lib/developer-portal-store';
import {
  AuthorizationError,
  deleteStoredSession,
  finalizeAuthorization,
  listStoredSessions,
} from '@atcute/oauth-browser-client';

export function CallbackHandler({ locale }: { locale: string }) {
  const t = useTranslations('Developers');
  const router = useRouter();
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;

    initOAuth(`${window.location.origin}/${locale}/developers/verify/callback`);

    const processCallback = async () => {
      // #state がある → PDS からの OAuth コールバック
      if (typeof window !== 'undefined' && window.location.hash) {
        const params = new URLSearchParams(window.location.hash.slice(1));
        if (params.has('state')) {
          try {
            const result = await finalizeAuthorization(params);
            const activeSub = result?.session?.info?.sub;
            if (activeSub) {
              for (const storedSub of listStoredSessions()) {
                if (storedSub !== activeSub) {
                  try {
                    deleteStoredSession(storedSub);
                  } catch (cleanupErr) {
                    console.warn('Failed to remove previous OAuth session:', cleanupErr);
                  }
                }
              }
              resetDeveloperPortalStore();
              warmDeveloperSession(result.session);
            }
          } catch (e: unknown) {
            const isUserCancelled =
              params.get('error') === 'access_denied' ||
              (e instanceof AuthorizationError && e.error === 'access_denied') ||
              (typeof e === 'object' && e !== null && 'error' in e && (e as { error?: unknown }).error === 'access_denied');
            if (!isUserCancelled) {
              console.error('OAuth callback failed:', e);
            }
          }
          router.replace(`/${locale}/developers/verify`);
          return;
        }
      }

      router.replace(`/${locale}/developers/verify`);
    };

    void processCallback();
  }, [locale, router, t]);

  return (
    <Center style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'var(--mantine-color-body)',
      zIndex: 1000,
      textAlign: 'center',
    }}>
      <Stack align="center" gap="md">
        <Loader size={50} variant="bars" color="blue" />
        <Text fw={600} size="xl">{t('authenticating_title')}</Text>
        <Text size="sm" c="dimmed">
          {t('authenticating_message', { domain: 'atproto', pds: 'PDS' })}
        </Text>
      </Stack>
    </Center>
  );
}
