import { Text, Stack, Group, Avatar } from '@mantine/core';
import { PassportPage } from '@/components/PassportBook';
import { getTranslations } from 'next-intl/server';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { type AppBskyActorDefs } from '@atcute/bluesky';
import { getProfile } from '@/lib/atproto';
import { resolveIdentity } from '@/lib/atproto-server';
import { AddHandleClient } from './AddHandleClient';
import { getCallbackUrlError, getCancelCallbackUrl } from '@/lib/callback-url';
import { noIndexMetadata } from '@/lib/seo';

export const metadata = noIndexMetadata;

export default async function AddPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ handle?: string; callback?: string; atpstate?: string; return_errors?: string }>;
}) {
  const { locale } = await params;
  const { handle, callback, atpstate, return_errors: returnErrors } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Add' });

  if (!handle) {
    return (
      <PassportPage title={t('title')}><Text c="red" size="lg">{t('invalid_handle')}</Text></PassportPage>
    );
  }

  if (callback) {
    const callbackError = getCallbackUrlError(callback);
    if (callbackError) {
      return (
        <PassportPage title={t('title')}><Text c="red" size="lg">{callbackError}</Text></PassportPage>
      );
    }
  }

  const resolved = await resolveIdentity(handle);
  if (!resolved) {
    return (
      <PassportPage title={t('title')}><Text c="red" size="lg">{t('invalid_handle')}</Text></PassportPage>
    );
  }

  const uuid = await getSessionUuid();
  let isAlreadyRegistered = false;
  let handleCount = 0;
  if (uuid) {
    const associations = await getAssociations(uuid);
    isAlreadyRegistered = associations.some(a => a.did === resolved.did);
    handleCount = associations.length;
  }

  const profile: AppBskyActorDefs.ProfileViewDetailed | null = await getProfile(resolved.did);

  return (
    <PassportPage title={t('title')}>
      <Stack gap="lg">
        <Text size="sm">{t('description', { handle: resolved.handle ?? handle })}</Text>
        <Group wrap="nowrap" gap="md">
          <Avatar src={profile?.avatar} size={48} radius="md" />
          <Stack gap={0} style={{ flex: 1, overflow: 'hidden' }}>
            <Text fw={600} size="lg" truncate>{profile?.displayName || resolved.handle || handle}</Text>
            <Text size="sm" c="var(--mantine-color-anchor)" truncate>@{resolved.handle || handle}</Text>
          </Stack>
        </Group>

        <AddHandleClient
          handle={resolved.handle ?? handle}
          did={resolved.did}
          pdsUrl={resolved.pdsUrl}
          callback={callback}
          atpstate={atpstate}
          isAlreadyRegistered={isAlreadyRegistered}
          needsConsent={handleCount === 0}
          cancelUrl={getCancelCallbackUrl(callback, atpstate, returnErrors)}
        />
      </Stack>
    </PassportPage>
  );
}
