import { getExternalAppInfoSources } from './app-info-source';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';
import { lookupAppInfoBySources } from './atstore';
import { fetchAndValidateOAuthClientMetadata } from './oauth-client-metadata-fetch';
import type { VerifiedDomain } from './security';

const TTL = 24 * 60 * 60 * 1000;
const pending = new Map<string, Promise<VerifiedDomain>>();

export function isProfileStale(domain: VerifiedDomain) {
  const sources = getExternalAppInfoSources(domain);
  return (
    sources.length > 0 &&
    (Date.now() - (domain.atstoreProfileCheckedAt ?? 0) >= TTL ||
      domain.atstoreIconUrl === undefined ||
      domain.atstoreFullDescription === undefined ||
      domain.atstoreLocalized === undefined ||
      (sources.includes('atstore') && domain.atstorePublishedByDeveloper === undefined))
  );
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
  if (sources.length === 0) return domain;
  const method = domain.method ?? 'oauth';
  const { data, unavailable } = await lookupAppInfoBySources(sources, domain.domain, method);
  if (unavailable) return domain;
  const now = Date.now();
  const patch: Partial<VerifiedDomain> = { atstoreProfileCheckedAt: now };
  if (data) {
    if (data.name && !domain.oauthClientId) patch.appName = data.name;
    patch.atstoreCategoriesCheckedAt = now;
    patch.atstoreCategorySlugs = data.categorySlugs;
    patch.atstoreIconUrl = data.iconUrl ?? null;
    patch.atstoreFullDescription = data.fullDescription ?? null;
    patch.atstoreLocalized = data.localized ?? null;
    if (sources.includes('atstore')) {
      patch.atstorePublishedByDeveloper = data.publishedByDeveloper ?? null;
    }
    if (data.description && (!domain.description || domain.description === domain.atstoreDescription || domain.description === data.description)) {
      patch.description = patch.atstoreDescription = data.description;
    }
  } else {
    if (domain.atstoreIconUrl === undefined) patch.atstoreIconUrl = null;
    if (domain.atstoreFullDescription === undefined) patch.atstoreFullDescription = null;
    if (domain.atstoreLocalized === undefined) patch.atstoreLocalized = null;
    if (sources.includes('atstore') && domain.atstorePublishedByDeveloper === undefined) {
      patch.atstorePublishedByDeveloper = null;
    }
  }
  const managed = domain.oauthClientId && domain.oauthClientId === domain.atstoreOAuthClientId;
  const hasManualLinks = !domain.oauthClientId && (domain.privacyPolicyUrl || domain.termsOfServiceUrl);
  const clientId = managed ? data?.oauthClientId ?? domain.oauthClientId : domain.oauthClientId ?? data?.oauthClientId;
  if (clientId && !hasManualLinks) {
    const result = await fetchAndValidateOAuthClientMetadata(clientId, domain.domain, method);
    if (result.ok) {
      Object.assign(patch, result.metadata);
      if (!result.metadata.appName && data?.name) patch.appName = data.name;
      if (clientId === data?.oauthClientId) patch.atstoreOAuthClientId = result.metadata.oauthClientId;
    } else {
      // Retry failed metadata sooner without removing the last valid links.
      patch.atstoreProfileCheckedAt = now - TTL + 5 * 60 * 1000;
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
    ConditionExpression: '#owner = :expectedDid AND #version = :expectedVerifiedAt AND (attribute_not_exists(#atstoreProfileCheckedAt) OR #atstoreProfileCheckedAt < :atstoreProfileCheckedAt)',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ReturnValues: 'ALL_NEW',
  })) as { Attributes?: VerifiedDomain };
  return response.Attributes ?? domain;
}
