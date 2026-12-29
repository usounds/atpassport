import { getAppInfoSources } from './app-info-source';
import type { NetAtpassportVerifyList } from '@/lexicons/index';
import type { VerifiedDomain } from './security';
import { normalizeCategorySlugs } from './atstore-category-types';

export function toVerifiedDomainView(d: VerifiedDomain): NetAtpassportVerifyList.Domain {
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
    ...(d.appName ? { appName: d.appName } : {}),
    ...(d.appUrl ? { appUrl: d.appUrl as NetAtpassportVerifyList.Domain['appUrl'] } : {}),
    ...(d.description ? { description: d.description } : {}),
    ...(d.oauthClientId && d.oauthClientId === d.atstoreOAuthClientId ? { atstoreOAuthManaged: true } : {}),
    ...(d.description && d.description === d.atstoreDescription ? { atstoreDescriptionManaged: true } : {}),
    ...(d.category ? { category: d.category } : {}),
    ...(Array.isArray(d.categorySlugs) ? { categorySlugs: normalizeCategorySlugs(d.categorySlugs) } : {}),
    ...(Array.isArray(d.atstoreCategorySlugs) ? { atstoreCategorySlugs: normalizeCategorySlugs(d.atstoreCategorySlugs) } : {}),
    ...(d.boardingUrl ? { boardingUrl: d.boardingUrl as NetAtpassportVerifyList.Domain['boardingUrl'] } : {}),
    ...(d.boardingMode ? { boardingMode: d.boardingMode } : {}),
    ...(d.metadataSyncedAt ? { metadataSyncedAt: d.metadataSyncedAt } : {}),
  };
}
