import { getExternalAppInfoSources } from './app-info-source';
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
    | 'appName'
    | 'appUrl'
    | 'privacyPolicyUrl'
    | 'termsOfServiceUrl'
    | 'oauthClientId'
    | 'description'
    | 'atstoreAppName'
    | 'atstoreAppUrl'
    | 'atstorePrivacyPolicyUrl'
    | 'atstoreTermsOfServiceUrl'
    | 'atstoreOAuthClientId'
    | 'atstoreIconUrl'
    | 'atstoreDescription'
    | 'atstoreFullDescription'
  >,
): ResolvedDomainDisplay {
  const externalSources = getExternalAppInfoSources(domain);
  const usesExternal = externalSources.length > 0;
  const usesAtStore = externalSources.includes('atstore');
  const useAtStoreOAuth = usesAtStore && !domain.oauthClientId && Boolean(domain.atstoreOAuthClientId);

  const appName = domain.oauthClientId
    ? (domain.appName || (usesExternal ? domain.atstoreAppName : null) || null)
    : ((usesExternal ? domain.atstoreAppName : null) || domain.appName || null);

  const appUrl = domain.oauthClientId
    ? (domain.appUrl || (usesExternal ? domain.atstoreAppUrl : null) || null)
    : ((usesExternal ? domain.atstoreAppUrl : null) || domain.appUrl || null);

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

  const iconUrl = usesExternal ? (domain.atstoreIconUrl ?? null) : null;

  const description = usesExternal
    ? (domain.atstoreFullDescription || domain.atstoreDescription || domain.description || null)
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
