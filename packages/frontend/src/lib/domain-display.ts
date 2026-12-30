import { getDirectoryExternalAppInfoSources, getExternalAppInfoSources } from './app-info-source';
import type { VerifiedDomain } from './security';

export interface ResolvedDomainDisplay {
  usesExternal: boolean;
  usesAtStore: boolean;
  useAtStoreOAuth: boolean;
  appName: string | null;
  appUrl: string | null;
  privacyPolicyUrl: string | null;
  termsOfServiceUrl: string | null;
  iconUrl: string | null;
  description: string | null;
}

export function resolveDomainDisplay(
  domain: Pick<
    VerifiedDomain,
    | 'appInfoSources'
    | 'atstorePublishedByDeveloper'
    | 'tokimekiVerifiedByDeveloper'
    | 'appName'
    | 'appUrl'
    | 'privacyPolicyUrl'
    | 'termsOfServiceUrl'
    | 'oauthClientId'
    | 'description'
    | 'externalAppInfoName'
    | 'externalAppInfoUrl'
    | 'atstorePrivacyPolicyUrl'
    | 'atstoreTermsOfServiceUrl'
    | 'atstoreOAuthClientId'
    | 'atstoreOAuthSyncedAt'
    | 'externalAppInfoIconUrl'
    | 'externalAppInfoDescription'
    | 'externalAppInfoFullDescription'
  >,
  options?: { includeDeveloperApprovedAtStore?: boolean },
): ResolvedDomainDisplay {
  const externalSources = options?.includeDeveloperApprovedAtStore
    ? getDirectoryExternalAppInfoSources(domain)
    : getExternalAppInfoSources(domain);
  const usesExternal = externalSources.length > 0;
  const usesAtStore = externalSources.includes('atstore');
  const useAtStoreOAuth = usesAtStore && !domain.oauthClientId &&
    Boolean(domain.atstoreOAuthClientId && domain.atstoreOAuthSyncedAt);

  const appName = domain.oauthClientId
    ? (domain.appName || (usesExternal ? domain.externalAppInfoName : null) || null)
    : ((usesExternal ? domain.externalAppInfoName : null) || domain.appName || null);

  const appUrl = domain.oauthClientId
    ? (domain.appUrl || (usesExternal ? domain.externalAppInfoUrl : null) || null)
    : ((usesExternal ? domain.externalAppInfoUrl : null) || domain.appUrl || null);

  const privacyPolicyUrl = domain.oauthClientId
    ? (domain.privacyPolicyUrl ?? null)
    : useAtStoreOAuth
      ? (domain.atstorePrivacyPolicyUrl ?? domain.privacyPolicyUrl ?? null)
      : (domain.privacyPolicyUrl ?? null);

  const termsOfServiceUrl = domain.oauthClientId
    ? (domain.termsOfServiceUrl ?? null)
    : useAtStoreOAuth
      ? (domain.atstoreTermsOfServiceUrl ?? domain.termsOfServiceUrl ?? null)
      : (domain.termsOfServiceUrl ?? null);

  const iconUrl = usesExternal ? (domain.externalAppInfoIconUrl ?? null) : null;

  const description = usesExternal
    ? (domain.externalAppInfoFullDescription || domain.externalAppInfoDescription || domain.description || null)
    : (domain.description || null);

  return {
    usesExternal,
    usesAtStore,
    useAtStoreOAuth,
    appName,
    appUrl,
    privacyPolicyUrl,
    termsOfServiceUrl,
    iconUrl,
    description,
  };
}
