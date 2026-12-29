'use client';

import { Stack, Text, Loader, Center } from '@mantine/core';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { initOAuth } from '@/lib/oauth';
import { AtPassport } from '@atpassport/client/core';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';
import { createAuthorizationUrl } from '@atcute/oauth-browser-client';
import { isActorIdentifier } from '@atcute/lexicons/syntax';

export function PassportCallbackHandler({
  locale,
  parsedHandle,
}: {
  locale: string;
  parsedHandle: string | null;
}) {
  const t = useTranslations('Developers');
  const router = useRouter();
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;

    initOAuth(`${window.location.origin}/${locale}/developers/verify/callback`);

    const processCallback = async () => {
      // 1. parsedHandle がある → atpassport からの戻り、OAuth を開始
      if (parsedHandle) {
        if (!isActorIdentifier(parsedHandle)) {
          router.replace(`/${locale}/developers/verify`);
          return;
        }

        try {
          const scope = 'atproto include:net.atpassport.permissionSet';
          const authUrl = await createAuthorizationUrl({
            target: {
              type: 'account',
              identifier: parsedHandle,
            },
            scope,
            prompt: 'consent',
          });
          window.location.assign(authUrl);
        } catch (e: unknown) {
          console.error('OAuth start failed:', e);
          router.replace(`/${locale}/developers/verify`);
        }
        return;
      }

      // 2. iss / login_hint がある → 直接ログインを開始
      if (typeof window !== 'undefined') {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.has('iss') || currentUrl.searchParams.has('login_hint')) {
          try {
            const atp = new AtPassport({
              callbackUrl: `${window.location.origin}/${locale}/developers/verify/atpassport/callback`,
              baseUrl: window.location.origin,
              lang: locale as 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es',
              cookie: atpstateCookieOptions(window.location.protocol),
            });
            if (atp.startIfRequested()) {
              return;
            }
          } catch (e: unknown) {
            console.warn('Direct sign-in initiation failed:', e);
          }
        }
      }

      // 3. どれもない → verify ページに戻す
      router.replace(`/${locale}/developers/verify`);
    };

    void processCallback();
  }, [locale, parsedHandle, router, t]);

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
