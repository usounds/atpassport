import { PassportPage } from '@/components/PassportBook';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { IconAlertCircle, IconUser } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import { getAssociations } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { type AppBskyActorDefs } from '@atcute/bluesky';
import { getProfile } from '@/lib/atproto';
import { resolveIdentity } from '@/lib/atproto-server';
import { AddHandleClient } from './AddHandleClient';
import { getCallbackUrlError, getCancelCallbackUrl } from '@/lib/callback-url';
import { findVerifiedDomainForHostname, verifyDomain } from '@/lib/security';
import { isAppAccessConfirmed, normalizeAppOrigin } from '@/lib/app-access';
import { noIndexMetadata } from '@/lib/seo';

export const metadata = noIndexMetadata;

function AddErrorPage({ title, message }: { title: string; message: string }) {
  return (
    <PassportPage variant="refreshed" title={title}>
      <Alert variant="destructive">
        <IconAlertCircle size={16} strokeWidth={1.75} aria-hidden="true" focusable="false" />
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    </PassportPage>
  );
}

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
    return <AddErrorPage title={t('title')} message={t('invalid_handle')} />;
  }

  let appOrigin = '';
  let callbackDomain = '';
  let isLoopback = false;
  let matchesRegisteredLoginOrigin = false;

  if (callback) {
    const callbackError = getCallbackUrlError(callback);
    if (callbackError) {
      return <AddErrorPage title={t('title')} message={callbackError} />;
    }
    appOrigin = normalizeAppOrigin(callback) ?? '';
    if (!appOrigin) {
      return <AddErrorPage title={t('title')} message="Invalid callback URL" />;
    }
    const callbackUrl = new URL(callback);
    callbackDomain = callbackUrl.hostname;
    const lowerHostname = callbackDomain.toLowerCase();
    isLoopback = lowerHostname === 'localhost'
      || lowerHostname === '127.0.0.1'
      || lowerHostname === '[::1]'
      || lowerHostname.endsWith('.localhost');
  }

  const resolved = await resolveIdentity(handle);
  if (!resolved) {
    return <AddErrorPage title={t('title')} message={t('invalid_handle')} />;
  }

  const uuid = await getSessionUuid();
  let associations: Awaited<ReturnType<typeof getAssociations>> = [];
  let isAlreadyRegistered = false;
  let handleCount = 0;
  if (uuid) {
    associations = await getAssociations(uuid, true);
    isAlreadyRegistered = associations.some(a => a.did === resolved.did);
    handleCount = associations.length;
  }

  let verified = false;
  let reason: string | undefined;
  if (callback) {
    const dbEntry = await findVerifiedDomainForHostname(callbackDomain);
    if (dbEntry) {
      verified = true;
      reason = 'db';
      if (dbEntry.boardingUrl) {
        try {
          matchesRegisteredLoginOrigin = new URL(dbEntry.boardingUrl).origin === new URL(callback).origin;
        } catch {
          matchesRegisteredLoginOrigin = false;
        }
      }
    }
    if (!verified) {
      const result = verifyDomain(callbackDomain, associations.map((assoc) => assoc.handle));
      verified = result.verified;
      reason = result.reason;
    }
  }
  if (reason === 'banned') {
    return (
      <AddErrorPage
        title={t('title')}
        message="Access denied: This domain is banned."
      />
    );
  }

  const appAccessConfirmed = Boolean(
    uuid && appOrigin && await isAppAccessConfirmed(uuid, appOrigin),
  );
  const requiresAppConfirmation = Boolean(
    callback
    && appOrigin
    && !appAccessConfirmed
    && ((verified && !isLoopback) || matchesRegisteredLoginOrigin),
  );

  const profile: AppBskyActorDefs.ProfileViewDetailed | null = await getProfile(resolved.did);

  return (
    <PassportPage variant="refreshed" title={t('title')}>
      <div className="flex min-w-0 flex-col gap-6">
        <p className="text-sm leading-[1.6] text-foreground [overflow-wrap:anywhere]">
          {t('description', { handle: resolved.handle ?? handle })}
        </p>
        <div className="flex min-w-0 items-start gap-4">
          <Avatar className="size-12 shrink-0 rounded-md" aria-hidden="true">
            {profile?.avatar && (
              <AvatarImage src={profile.avatar} alt="" className="object-cover" />
            )}
            <AvatarFallback className="rounded-md">
              <IconUser size={16} strokeWidth={1.75} aria-hidden="true" />
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-[1.5] font-semibold text-foreground [overflow-wrap:anywhere]">
              {profile?.displayName || resolved.handle || handle}
            </p>
            <p className="text-sm leading-[1.5] text-muted-foreground [overflow-wrap:anywhere]">
              <bdi dir="ltr">@{resolved.handle || handle}</bdi>
            </p>
          </div>
        </div>

        <AddHandleClient
          handle={resolved.handle ?? handle}
          did={resolved.did}
          pdsUrl={resolved.pdsUrl}
          callback={callback}
          atpstate={atpstate}
          isAlreadyRegistered={isAlreadyRegistered}
          needsConsent={handleCount === 0}
          cancelUrl={getCancelCallbackUrl(callback, atpstate, returnErrors)}
          appOrigin={appOrigin}
          isVerified={verified}
          isLoopback={isLoopback}
          requiresConfirmation={requiresAppConfirmation}
        />
      </div>
    </PassportPage>
  );
}
