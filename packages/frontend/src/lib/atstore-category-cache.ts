import { getExternalAppInfoSources } from './app-info-source';
import { after } from 'next/server';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import {
  lookupExternalDeveloperVerifications,
  mergeAppInfoResults,
  type AtStoreLookupResult,
} from './atstore';
import { lookupTokimekiAtmosphereByDomain } from './tokimeki-atmosphere';
import type { VerifiedDomain } from './security';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';

const CACHE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_REFRESH_PER_REQUEST = 3;
const pending = new Set<string>();

function needsRichBackfill(domain: VerifiedDomain): boolean {
  return (
    domain.atstoreIconUrl === undefined ||
    domain.atstoreFullDescription === undefined ||
    domain.atstoreLocalized === undefined
  );
}

function needsAppInfoRefresh(domain: VerifiedDomain, now: number): boolean {
  const sources = getExternalAppInfoSources(domain);
  return (
    sources.length > 0 &&
    (domain.atstoreProfileSourcesKey !== sources.join(',') ||
      now - (domain.atstoreCategoriesCheckedAt ?? 0) >= CACHE_AGE_MS ||
      needsRichBackfill(domain))
  );
}

function needsVerificationRefresh(domain: VerifiedDomain, now: number): boolean {
  return (
    now - (domain.externalVerificationsCheckedAt ?? 0) >= CACHE_AGE_MS ||
    domain.atstorePublishedByDeveloper === undefined ||
    domain.tokimekiVerifiedByDeveloper === undefined
  );
}

export async function cacheAtStoreCategories(
  domain: VerifiedDomain,
  result: AtStoreLookupResult | null,
  verifications?: { atstore?: boolean; tokimeki?: boolean },
): Promise<void> {
  const sources = getExternalAppInfoSources(domain);
  const shouldWriteAppInfo = sources.length > 0 && result !== null;
  if (!shouldWriteAppInfo && !verifications) return;

  const now = Date.now();
  const names: Record<string, string> = {
    '#domain': 'domain', '#owner': 'verifiedByDid', '#verifiedAt': 'verifiedAt',
  };
  const values: Record<string, unknown> = {
    ':expectedDid': domain.verifiedByDid, ':expectedVerifiedAt': domain.verifiedAt,
  };
  const set: string[] = [];

  if (shouldWriteAppInfo) {
    names['#checkedAt'] = 'atstoreCategoriesCheckedAt';
    values[':checkedAt'] = now;
    set.push('#checkedAt = :checkedAt');

    names['#sourcesKey'] = 'atstoreProfileSourcesKey';
    values[':sourcesKey'] = sources.join(',');
    set.push('#sourcesKey = :sourcesKey');

    if (result && result.found && result.data) {
      names['#slugs'] = 'atstoreCategorySlugs';
      values[':slugs'] = result.data.categorySlugs;
      set.push('#slugs = :slugs');

      names['#iconUrl'] = 'atstoreIconUrl';
      values[':iconUrl'] = result.data.iconUrl ?? null;
      set.push('#iconUrl = :iconUrl');

      names['#fullDesc'] = 'atstoreFullDescription';
      values[':fullDesc'] = result.data.fullDescription ?? null;
      set.push('#fullDesc = :fullDesc');

      names['#localized'] = 'atstoreLocalized';
      values[':localized'] = result.data.localized ?? null;
      set.push('#localized = :localized');

      if (result.data.name) {
        names['#atstoreAppName'] = 'atstoreAppName';
        values[':atstoreAppName'] = result.data.name;
        set.push('#atstoreAppName = :atstoreAppName');
      }

      if (result.data.externalUrl) {
        names['#atstoreAppUrl'] = 'atstoreAppUrl';
        values[':atstoreAppUrl'] = result.data.externalUrl;
        set.push('#atstoreAppUrl = :atstoreAppUrl');
      }

      if (result.data.description) {
        names['#atstoreDesc'] = 'atstoreDescription';
        values[':atstoreDesc'] = result.data.description;
        set.push('#atstoreDesc = :atstoreDesc');
      }
    } else if (result && !result.unavailable) {
      if (domain.atstoreIconUrl === undefined) {
        names['#iconUrl'] = 'atstoreIconUrl';
        values[':iconUrl'] = null;
        set.push('#iconUrl = :iconUrl');
      }
      if (domain.atstoreFullDescription === undefined) {
        names['#fullDesc'] = 'atstoreFullDescription';
        values[':fullDesc'] = null;
        set.push('#fullDesc = :fullDesc');
      }
      if (domain.atstoreLocalized === undefined) {
        names['#localized'] = 'atstoreLocalized';
        values[':localized'] = null;
        set.push('#localized = :localized');
      }
    }
  }

  if (verifications) {
    names['#verCheckedAt'] = 'externalVerificationsCheckedAt';
    values[':verCheckedAt'] = now;
    set.push('#verCheckedAt = :verCheckedAt');

    if (verifications.atstore !== undefined) {
      names['#publishedByDev'] = 'atstorePublishedByDeveloper';
      values[':publishedByDev'] = verifications.atstore;
      set.push('#publishedByDev = :publishedByDev');
    }
    if (verifications.tokimeki !== undefined) {
      names['#tokimekiVerified'] = 'tokimekiVerifiedByDeveloper';
      values[':tokimekiVerified'] = verifications.tokimeki;
      set.push('#tokimekiVerified = :tokimekiVerified');
    }
  }

  if (!set.length) return;

  await db.send(new UpdateCommand({
    TableName: VERIFIED_DOMAINS_TABLE_NAME,
    Key: { domain: domain.domain },
    UpdateExpression: `SET ${set.join(', ')}`,
    ConditionExpression: 'attribute_exists(#domain) AND #owner = :expectedDid AND #verifiedAt = :expectedVerifiedAt',
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  }));
}

export function scheduleAtStoreCategoryRefresh(domains: VerifiedDomain[]): void {
  const now = Date.now();
  const stale = domains
    .filter(
      (domain) =>
        (needsAppInfoRefresh(domain, now) || needsVerificationRefresh(domain, now)) &&
        !pending.has(domain.domain),
    )
    .sort((a, b) => (a.externalVerificationsCheckedAt ?? a.atstoreCategoriesCheckedAt ?? 0) - (b.externalVerificationsCheckedAt ?? b.atstoreCategoriesCheckedAt ?? 0))
    .slice(0, MAX_REFRESH_PER_REQUEST);
  if (!stale.length) return;

  after(async () => {
    await Promise.all(stale.map(async (domain) => {
      if (pending.has(domain.domain)) return;
      pending.add(domain.domain);
      try {
        const sources = getExternalAppInfoSources(domain);
        const method = domain.method ?? 'oauth';
        const refreshApp = needsAppInfoRefresh(domain, Date.now());
        const [verifications, tokimekiResult] = await Promise.all([
          lookupExternalDeveloperVerifications(domain.domain, method),
          refreshApp && sources.includes('tokimeki')
            ? lookupTokimekiAtmosphereByDomain(domain.domain, method)
            : Promise.resolve(null),
        ]);
        const appResult = refreshApp
          ? mergeAppInfoResults(
              sources.includes('atstore') ? verifications.atStoreResult : null,
              sources.includes('tokimeki') ? tokimekiResult : null,
            )
          : null;
        await cacheAtStoreCategories(domain, appResult, {
          atstore: verifications.atstore,
          tokimeki: verifications.tokimeki,
        });
      } catch {
        // Preserve the existing cache on network or concurrent update failures.
      } finally {
        pending.delete(domain.domain);
      }
    }));
  });
}
