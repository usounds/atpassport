import { getExternalAppInfoSources } from './app-info-source';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';
import { lookupAppInfoBySources, type AtStoreLookupData } from './atstore';
import { fetchAndValidateOAuthClientMetadata } from './oauth-client-metadata-fetch';
import type { VerifiedDomain } from './security';

const TTL = 24 * 60 * 60 * 1000;
const pending = new Map<string, Promise<VerifiedDomain>>();

function isExternalStale(domain: VerifiedDomain): boolean {
  const sources = getExternalAppInfoSources(domain);
  const sourcesKey = sources.join(',');
  return (
    sources.length > 0 &&
    (domain.externalAppInfoSourcesKey !== sourcesKey ||
      Date.now() - (domain.externalAppInfoCheckedAt ?? 0) >= TTL ||
      domain.externalAppInfoIconUrl === undefined ||
      domain.externalAppInfoFullDescription === undefined ||
      domain.externalAppInfoLocalized === undefined ||
      domain.externalAppInfoFieldSources === undefined ||
      (sources.includes('atstore') &&
        (domain.externalAppInfoHeroImageUrl === undefined || domain.externalAppInfoScreenshotUrls === undefined || domain.atstorePublishedByDeveloper === undefined || domain.atstoreOAuthClientId === undefined)))
  );
}

function isManualOAuthStale(domain: VerifiedDomain): boolean {
  if (!domain.oauthClientId) return false;
  const syncedAt = domain.metadataSyncedAt ? Date.parse(domain.metadataSyncedAt) : Number.NaN;
  return !Number.isFinite(syncedAt) || Date.now() - syncedAt >= TTL;
}

function isAtStoreOAuthStale(domain: VerifiedDomain): boolean {
  const sources = getExternalAppInfoSources(domain);
  if (!sources.includes('atstore') || !domain.atstoreOAuthClientId) return false;
  const syncedAt = domain.atstoreOAuthSyncedAt ? Date.parse(domain.atstoreOAuthSyncedAt) : Number.NaN;
  return !Number.isFinite(syncedAt) || Date.now() - syncedAt >= TTL;
}

export function isProfileStale(domain: VerifiedDomain) {
  return isExternalStale(domain) || isManualOAuthStale(domain) || isAtStoreOAuthStale(domain);
}

export function refreshProfile(domain: VerifiedDomain): Promise<VerifiedDomain> {
  if (!isProfileStale(domain)) return Promise.resolve(domain);
  const key = JSON.stringify([domain.verifiedByDid, domain.domain, domain.verifiedAt]);
  const active = pending.get(key);
  if (active) return active;
  const task = refresh(domain).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

async function refresh(domain: VerifiedDomain): Promise<VerifiedDomain> {
  const sources = getExternalAppInfoSources(domain);
  const sourcesKey = sources.join(',');
  const externalStale = isExternalStale(domain);
  const manualOAuthStale = isManualOAuthStale(domain);
  const atstoreOAuthStale = isAtStoreOAuthStale(domain);
  if (!externalStale && !manualOAuthStale && !atstoreOAuthStale) return domain;

  const method = domain.method ?? 'oauth';
  let data: AtStoreLookupData | null = null;
  const now = Date.now();
  const nextCheckedAt = Math.max(now, (domain.externalAppInfoCheckedAt ?? 0) + 1);
  const patch: Partial<VerifiedDomain> = { externalAppInfoCheckedAt: nextCheckedAt };

  if (externalStale) {
    const res = await lookupAppInfoBySources(sources, domain.domain, method);
    if (res.unavailable) return domain;
    data = res.data;
    patch.externalAppInfoSourcesKey = sourcesKey;
    if (data) {
      if (domain.appInfoSources == null) patch.appInfoSources = sources;
      patch.externalAppInfoCategoriesCheckedAt = now;
      patch.externalAppInfoCategorySlugs = data.categorySlugs;
      patch.externalAppInfoName = data.name ?? null;
      patch.externalAppInfoUrl = data.externalUrl ?? null;
      patch.externalAppInfoIconUrl = data.iconUrl ?? null;
      if (data.heroImageUrl !== undefined) patch.externalAppInfoHeroImageUrl = data.heroImageUrl;
      if (data.screenshotUrls !== undefined) patch.externalAppInfoScreenshotUrls = data.screenshotUrls;
      patch.externalAppInfoFullDescription = data.fullDescription ?? null;
      patch.externalAppInfoLocalized = data.localized ?? null;
      patch.externalAppInfoFieldSources = data.fieldSources ?? null;
      if (data.description) patch.externalAppInfoDescription = data.description;
      if (sources.includes('atstore')) {
        patch.atstorePublishedByDeveloper = data.publishedByDeveloper ?? null;
        patch.atstoreOAuthClientId = data.oauthClientId ?? null;
      }
    } else {
      if (domain.externalAppInfoIconUrl === undefined) patch.externalAppInfoIconUrl = null;
      if (domain.externalAppInfoHeroImageUrl === undefined) patch.externalAppInfoHeroImageUrl = null;
      if (domain.externalAppInfoScreenshotUrls === undefined) patch.externalAppInfoScreenshotUrls = [];
      if (domain.externalAppInfoFullDescription === undefined) patch.externalAppInfoFullDescription = null;
      if (domain.externalAppInfoLocalized === undefined) patch.externalAppInfoLocalized = null;
      if (domain.externalAppInfoFieldSources === undefined) patch.externalAppInfoFieldSources = null;
      if (sources.includes('atstore')) {
        if (domain.atstorePublishedByDeveloper === undefined) patch.atstorePublishedByDeveloper = null;
        patch.atstoreOAuthClientId = null;
      }
    }
  }

  if (sources.includes('atstore')) {
    const targetAtStoreClientId = externalStale
      ? (data?.oauthClientId ?? null)
      : (domain.atstoreOAuthClientId ?? null);
    if (targetAtStoreClientId && (targetAtStoreClientId !== domain.atstoreOAuthClientId || atstoreOAuthStale)) {
      const result = await fetchAndValidateOAuthClientMetadata(targetAtStoreClientId, domain.domain, method);
      if (result.ok) {
        patch.atstoreOAuthClientId = result.metadata.oauthClientId;
        patch.externalAppInfoName = result.metadata.appName ?? data?.name ?? domain.externalAppInfoName ?? null;
        if (result.metadata.appName) {
          patch.externalAppInfoFieldSources = {
            ...(patch.externalAppInfoFieldSources ?? domain.externalAppInfoFieldSources ?? {}),
            name: 'atstore',
          };
        }
        patch.externalAppInfoUrl = result.metadata.appUrl ?? data?.externalUrl ?? domain.externalAppInfoUrl ?? null;
        patch.atstorePrivacyPolicyUrl = result.metadata.privacyPolicyUrl;
        patch.atstoreTermsOfServiceUrl = result.metadata.termsOfServiceUrl;
        patch.atstoreOAuthSyncedAt = result.metadata.metadataSyncedAt;
      } else {
        // A changed client ID must not inherit the previous client's sync status.
        if (targetAtStoreClientId !== domain.atstoreOAuthClientId) {
          patch.atstoreOAuthSyncedAt = null;
        }
        // Retry failed metadata sooner without removing the last valid links.
        patch.externalAppInfoCheckedAt = now - TTL + 5 * 60 * 1000;
      }
    } else if (externalStale && !targetAtStoreClientId) {
      patch.atstoreOAuthClientId = null;
      patch.atstorePrivacyPolicyUrl = null;
      patch.atstoreTermsOfServiceUrl = null;
      patch.atstoreOAuthSyncedAt = null;
    }
  }

  if (manualOAuthStale) {
    const result = await fetchAndValidateOAuthClientMetadata(domain.oauthClientId!, domain.domain, method);
    if (result.ok) {
      Object.assign(patch, result.metadata);
    } else {
      patch.externalAppInfoCheckedAt = now - TTL + 5 * 60 * 1000;
    }
  }

  const names: Record<string, string> = { '#owner': 'verifiedByDid', '#version': 'verifiedAt' };
  const values: Record<string, unknown> = { ':expectedDid': domain.verifiedByDid, ':expectedVerifiedAt': domain.verifiedAt };
  const assignments = Object.entries(patch).map(([field, value]) => {
    names['#' + field] = field;
    values[':' + field] = value;
    return '#' + field + ' = :' + field;
  });
  const response = await db.send(new UpdateCommand({
    TableName: VERIFIED_DOMAINS_TABLE_NAME,
    Key: { domain: domain.domain },
    UpdateExpression: 'SET ' + assignments.join(', '),
    ConditionExpression: '#owner = :expectedDid AND #version = :expectedVerifiedAt AND (attribute_not_exists(#externalAppInfoCheckedAt) OR #externalAppInfoCheckedAt < :externalAppInfoCheckedAt)',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ReturnValues: 'ALL_NEW',
  })) as { Attributes?: VerifiedDomain };
  return response.Attributes ?? domain;
}
