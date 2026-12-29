import { isAtStoreLinked } from './atstore-link';
import { after } from 'next/server';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { lookupAtStoreByDomain, type AtStoreLookupResult } from './atstore';
import type { VerifiedDomain } from './security';
import { db, VERIFIED_DOMAINS_TABLE_NAME } from './db';

const CACHE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_REFRESH_PER_REQUEST = 3;
const pending = new Set<string>();

function needsRichBackfill(domain: VerifiedDomain): boolean {
  return (
    domain.atstoreIconUrl === undefined ||
    domain.atstoreFullDescription === undefined ||
    domain.atstoreLocalized === undefined ||
    domain.atstorePublishedByDeveloper === undefined
  );
}

export async function cacheAtStoreCategories(domain: VerifiedDomain, result: AtStoreLookupResult): Promise<void> {
  if (!isAtStoreLinked(domain)) return;
  const names: Record<string, string> = {
    '#domain': 'domain', '#owner': 'verifiedByDid', '#verifiedAt': 'verifiedAt', '#checkedAt': 'atstoreCategoriesCheckedAt',
  };
  const values: Record<string, unknown> = {
    ':expectedDid': domain.verifiedByDid, ':expectedVerifiedAt': domain.verifiedAt, ':checkedAt': Date.now(),
  };
  const set = ['#checkedAt = :checkedAt'];
  if (result.found && result.data) {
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

    names['#publishedByDev'] = 'atstorePublishedByDeveloper';
    values[':publishedByDev'] = result.data.publishedByDeveloper ?? null;
    set.push('#publishedByDev = :publishedByDev');

    if (result.data.description && (!domain.description || domain.description === domain.atstoreDescription)) {
      names['#desc'] = 'description';
      names['#atstoreDesc'] = 'atstoreDescription';
      values[':desc'] = result.data.description;
      values[':atstoreDesc'] = result.data.description;
      set.push('#desc = :desc', '#atstoreDesc = :atstoreDesc');
    }
  } else if (!result.unavailable) {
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
    if (domain.atstorePublishedByDeveloper === undefined) {
      names['#publishedByDev'] = 'atstorePublishedByDeveloper';
      values[':publishedByDev'] = null;
      set.push('#publishedByDev = :publishedByDev');
    }
  }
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
  const stale = domains.filter((domain) => isAtStoreLinked(domain) && (Date.now() - (domain.atstoreCategoriesCheckedAt ?? 0) >= CACHE_AGE_MS || needsRichBackfill(domain)) && !pending.has(domain.domain))
    .sort((a, b) => (a.atstoreCategoriesCheckedAt ?? 0) - (b.atstoreCategoriesCheckedAt ?? 0))
    .slice(0, MAX_REFRESH_PER_REQUEST);
  if (!stale.length) return;

  after(async () => {
    await Promise.all(stale.map(async (domain) => {
      if (pending.has(domain.domain)) return;
      pending.add(domain.domain);
      try {
        const result = await lookupAtStoreByDomain(domain.domain, domain.method ?? 'oauth', false);
        await cacheAtStoreCategories(domain, result);
      } catch {
        // Preserve the existing category cache on network or concurrent update failures.
      } finally {
        pending.delete(domain.domain);
      }
    }));
  });
}
