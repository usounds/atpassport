import type { VerifiedDomain } from './security';

export function isAtStoreLinked(domain: VerifiedDomain): boolean {
  // Existing registrations may predate the explicit preference.
  return domain.atstoreLinked ?? Boolean(domain.atstoreOAuthClientId || domain.atstoreDescription || domain.atstoreCategorySlugs?.length);
}
