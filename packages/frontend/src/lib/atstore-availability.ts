import { lookupAtStoreByDomain } from './atstore';

// Reuse a successful switch check on submission. Cold instances verify again.
const confirmed = new Map<string, number>();

export async function checkAtStore(domain: string, method: 'oauth' | 'file') {
  const key = method + ':' + domain;
  if ((confirmed.get(key) ?? 0) > Date.now()) return null;
  try {
    const result = await lookupAtStoreByDomain(domain, method, false);
    if (result.unavailable) return 'atstore_lookup_failed';
    if (!result.found || !result.data) return 'atstore_not_found';
    if (confirmed.size >= 256) confirmed.delete(confirmed.keys().next().value!);
    confirmed.set(key, Date.now() + 60_000);
    return null;
  } catch {
    return 'atstore_lookup_failed';
  }
}
