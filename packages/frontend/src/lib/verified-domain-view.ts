import { getAppInfoSources } from './app-info-source';
import type { NetAtpassportVerifyList } from '@/lexicons/index';
import type { VerifiedDomain } from './security';
import { normalizeCategorySlugs } from './atstore-category-types';
import { resolveDomainDisplay } from './domain-display';

export function toVerifiedDomainView(d: VerifiedDomain): NetAtpassportVerifyList.Domain {
  const display = resolveDomainDisplay(d);
  return {
    appInfoSources: getAppInfoSources(d),
    domain: d.domain as NetAtpassportVerifyList.Domain['domain'],
    status: d.status,
    verifiedAt: d.verifiedAt,
    isPublic: d.isPublic === 'true',
    method: d.method ?? 'oauth',
    ...(d.privacyPolicyUrl ? { privacyPolicyUrl: d.privacyPolicyUrl as NetAtpassportVerifyList.Domain['privacyPolicyUrl'] } : {}),
    ...(d.termsOfServiceUrl ? { termsOfServiceUrl: d.termsOfServiceUrl as NetAtpassportVerifyList.Domain['termsOfServiceUrl'] } : {}),
    ...(d.oauthClientId ? { oauthClientId: d.oauthClientId as NetAtpassportVerifyList.Domain['oauthClientId'] } : {}),
    ...(display.appName ? { appName: display.appName } : {}),
    ...(d.appUrl ? { appUrl: d.appUrl as NetAtpassportVerifyList.Domain['appUrl'] } : {}),
    ...(d.description ? { description: d.description } : {}),
    ...(d.atstoreOAuthClientId ? { atstoreOAuthManaged: true } : {}),
    ...(d.category ? { category: d.category } : {}),
    ...(Array.isArray(d.categorySlugs) ? { categorySlugs: normalizeCategorySlugs(d.categorySlugs) } : {}),
    ...(Array.isArray(d.externalAppInfoCategorySlugs) ? { externalAppInfoCategorySlugs: normalizeCategorySlugs(d.externalAppInfoCategorySlugs) } : {}),
    ...(d.boardingUrl ? { boardingUrl: d.boardingUrl as NetAtpassportVerifyList.Domain['boardingUrl'] } : {}),
    ...(d.boardingMode ? { boardingMode: d.boardingMode } : {}),
    ...(d.metadataSyncedAt ? { metadataSyncedAt: d.metadataSyncedAt } : {}),
  };
}
