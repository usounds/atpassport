import { redirect } from 'next/navigation';
import { Container, Text, Center } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import styles from '@/components/AssociationList.module.css';
import { AuthAccountList, type AuthBoardingConfig } from '@/components/AuthAccountList';
import { getSessionAssociationsAndSettings, type AssociationWithProfile, type ExpressDelay } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { verifyDomain, getVerifiedDomainFromDb } from '@/lib/security';
import { resolveDomainDisplay } from '@/lib/domain-display';
import { buildSuccessCallbackUrl, getCallbackUrlError, getCancelCallbackUrl } from '@/lib/callback-url';
import { consumeBoardingIntent } from '@/lib/boarding';
import { domainSchema } from '@/lib/schemas';
import { noIndexMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = noIndexMetadata;

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ callback?: string; atpstate?: string; return_errors?: string; boarding?: string }>;
}) {
  const { locale } = await params;
  const { callback: rawCallback, atpstate, return_errors: returnErrors, boarding: rawBoarding } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Auth' });

  let callback = rawCallback ?? '';
  let domain = '';
  let isLoopback = false;
  let verified = false;
  let reason: string | undefined = undefined;
  let matchedVerifiedDomain: string | null = null;
  let boardingConfig: AuthBoardingConfig | null = null;
  let termsOfServiceUrl: string | undefined;
  let privacyPolicyUrl: string | undefined;
  let cancelUrl: string | null = null;

  if (!rawCallback && rawBoarding) {
    const boardingDomain = rawBoarding.trim().toLowerCase();
    if (!domainSchema.safeParse(boardingDomain).success) {
      return (
        <Container size="sm" py="xl">
          <Center style={{ minHeight: '60vh' }}>
            <Text c="red" size="lg">{t('missing_callback')}</Text>
          </Center>
        </Container>
      );
    }

    const verifiedEntry = await getVerifiedDomainFromDb(boardingDomain);
    if (!verifiedEntry || !verifiedEntry.boardingUrl) {
      return (
        <Container size="sm" py="xl">
          <Center style={{ minHeight: '60vh' }}>
            <Text c="red" size="lg">{t('missing_callback')}</Text>
          </Center>
        </Container>
      );
    }

    callback = verifiedEntry.boardingUrl;
    domain = verifiedEntry.domain;
    verified = true;
    reason = 'db';
    const verifiedDisplay = resolveDomainDisplay(verifiedEntry);
    termsOfServiceUrl = verifiedDisplay.termsOfServiceUrl ?? undefined;
    privacyPolicyUrl = verifiedDisplay.privacyPolicyUrl ?? undefined;
    boardingConfig = {
      domain: verifiedEntry.domain,
      boardingUrl: verifiedEntry.boardingUrl,
    };
    cancelUrl = `/${locale}/directory`;

    try {
      const lowerHostname = new URL(callback).hostname.toLowerCase();
      isLoopback = lowerHostname === 'localhost' || lowerHostname === '127.0.0.1' || lowerHostname.endsWith('.localhost');
    } catch {
      return (
        <Container size="sm" py="xl">
          <Center style={{ minHeight: '60vh' }}>
            <Text c="red" size="lg">{t('missing_callback')}</Text>
          </Center>
        </Container>
      );
    }
  } else {
    if (!callback) {
      return (
        <Container size="sm" py="xl">
          <Center style={{ minHeight: '60vh' }}>
            <Text c="red" size="lg">{t('missing_callback')}</Text>
          </Center>
        </Container>
      );
    }

    const urlError = getCallbackUrlError(callback);
    try {
      const url = new URL(callback);
      domain = url.hostname;
      const lowerHostname = domain.toLowerCase();
      isLoopback = lowerHostname === 'localhost' || lowerHostname === '127.0.0.1' || lowerHostname.endsWith('.localhost');
    } catch {
      // getCallbackUrlError already captured this; keep domain empty for the error view.
    }

    if (urlError) {
      return (
        <Container size="sm" py="xl">
          <Center style={{ minHeight: '60vh' }}>
            <Text c="red" size="lg">{urlError}</Text>
          </Center>
        </Container>
      );
    }

    // 1. Check if domain is already verified in DB (including parent domains)
    const lowerDomain = domain.toLowerCase();
    const domainParts = lowerDomain.split('.');
    for (let i = 0; i < domainParts.length - 1; i++) {
      const currentDomain = domainParts.slice(i).join('.');
      const dbEntry = await getVerifiedDomainFromDb(currentDomain);
      if (dbEntry) {
        // file (well-known) verification: exact match only, no subdomain coverage
        // oauth (handle) verification: subdomains are also covered
        if (i === 0 || dbEntry.method !== 'file') {
          verified = true;
          reason = 'db';
          matchedVerifiedDomain = dbEntry.domain.toLowerCase();
          const dbDisplay = resolveDomainDisplay(dbEntry);
          termsOfServiceUrl = dbDisplay.termsOfServiceUrl ?? undefined;
          privacyPolicyUrl = dbDisplay.privacyPolicyUrl ?? undefined;
          break;
        }
      }
    }

    cancelUrl = getCancelCallbackUrl(callback, atpstate, returnErrors);
  }

  // Fetch associations and session settings on the server
  const uuid = await getSessionUuid();
  let items: AssociationWithProfile[] = [];
  let expressLogin = false;
  let expressTargetDid: string | null = null;
  let expressDelay: ExpressDelay = 'normal';
  if (uuid) {
    const sessionData = await getSessionAssociationsAndSettings(uuid);
    expressLogin = sessionData.expressLogin;
    expressTargetDid = sessionData.expressTargetDid;
    expressDelay = sessionData.expressDelay;
    items = sessionData.associations.map((assoc) => ({
      ...assoc,
      profile: null, // Initial state, profiles will be fetched on the client
    }));
  }

  // 2. Consume single-use direct sign-in intent bound to this @passport session
  //    so the user skips the second handle chooser and returns directly to the RP callback.
  if (!boardingConfig && uuid && atpstate && atpstate.trim() !== '') {
    let intentKey: string | null = matchedVerifiedDomain;
    if (!intentKey && isLoopback && process.env.NODE_ENV !== 'production') {
      try {
        intentKey = `origin:${new URL(callback).origin}`;
      } catch {
        intentKey = null;
      }
    }
    if (intentKey) {
      const intent = await consumeBoardingIntent(uuid, intentKey);
      if (intent && items.some((item) => item.did === intent.did)) {
        const targetUrl = buildSuccessCallbackUrl(callback, intent, atpstate);
        redirect(targetUrl);
      }
    }
  }

  // 3. If not verified in DB, check against user's current handles
  if (!verified) {
    const handles = items.map(i => i.handle);
    const result = verifyDomain(domain, handles);
    verified = result.verified;
    reason = result.reason;
  }

  // If banned, block immediately
  if (reason === 'banned') {
    return (
      <Container size="sm" py="xl">
        <Center style={{ minHeight: '60vh' }}>
          <Text c="red" size="lg">Access denied: This domain is banned.</Text>
        </Center>
      </Container>
    );
  }

  return (
    <div className="lp-hero">
      <Container size={568} className={styles.container}>
        <AuthAccountList
          initialItems={items}
          callback={callback}
          atpstate={atpstate}
          domain={domain}
          isVerified={verified}
          isLoopback={isLoopback}
          expressLogin={expressLogin}
          expressTargetDid={expressTargetDid}
          expressDelay={expressDelay}
          cancelUrl={cancelUrl}
          boarding={boardingConfig}
          termsOfServiceUrl={termsOfServiceUrl}
          privacyPolicyUrl={privacyPolicyUrl}
        />
      </Container>
    </div>
  );
}
