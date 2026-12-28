import { Container, Text, Center } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import styles from '@/components/AssociationList.module.css';
import { AuthAccountList } from '@/components/AuthAccountList';
import { getSessionAssociationsAndSettings, type AssociationWithProfile, type ExpressDelay } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { verifyDomain, getVerifiedDomainFromDb } from '@/lib/security';
import { getCallbackUrlError, getCancelCallbackUrl } from '@/lib/callback-url';
import { noIndexMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = noIndexMetadata;

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ callback?: string; atpstate?: string; return_errors?: string }>;
}) {
  const { locale } = await params;
  const { callback, atpstate, return_errors: returnErrors } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Auth' });

  if (!callback) {
    return (
      <Container size="sm" py="xl">
        <Center style={{ minHeight: '60vh' }}>
          <Text c="red" size="lg">{t('missing_callback')}</Text>
        </Center>
      </Container>
    );
  }

  let domain = '';
  const urlError = getCallbackUrlError(callback);
  let isLoopback = false;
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

  // 1. Check if domain is already verified in DB (including parent domains)
  let verified = false;
  let reason: string | undefined = undefined;

  // Check the domain and its parent domains
  // Check the domain and its parent domains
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
        break;
      }
    }
  }

  // 2. If not verified in DB, check against user's current handles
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
          cancelUrl={getCancelCallbackUrl(callback, atpstate, returnErrors)}
        />
      </Container>
    </div>
  );
}
