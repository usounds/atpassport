export const APP_INFO_SOURCES = ['manual', 'atstore', 'tokimeki'] as const;
export const EXTERNAL_APP_INFO_SOURCES = ['atstore', 'tokimeki'] as const;

export type AppInfoSource = (typeof APP_INFO_SOURCES)[number];
export type ExternalAppInfoSource = (typeof EXTERNAL_APP_INFO_SOURCES)[number];

export function isAppInfoSource(value: unknown): value is AppInfoSource {
  return typeof value === 'string' && (APP_INFO_SOURCES as readonly string[]).includes(value);
}

export function isExternalAppInfoSource(value: unknown): value is ExternalAppInfoSource {
  return typeof value === 'string' && (EXTERNAL_APP_INFO_SOURCES as readonly string[]).includes(value);
}

export function isValidAppInfoSourcesInput(value: unknown): value is AppInfoSource[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isAppInfoSource)) {
    return false;
  }
  const hasManual = value.includes('manual');
  const hasExternal = value.some(isExternalAppInfoSource);
  return !(hasManual && hasExternal);
}

export function normalizeAppInfoSources(value: unknown): AppInfoSource[] {
  if (!Array.isArray(value)) return ['manual'];
  const selected = new Set(value.filter(isExternalAppInfoSource));
  const external = EXTERNAL_APP_INFO_SOURCES.filter((source) => selected.has(source));
  return external.length > 0 ? external : ['manual'];
}

interface AppInfoSourceSelection {
  appInfoSources?: readonly string[] | null;
  atstorePublishedByDeveloper?: boolean | null;
  tokimekiVerifiedByDeveloper?: boolean | null;
}

export function getAppInfoSources(domain: AppInfoSourceSelection): AppInfoSource[] {
  if (domain.appInfoSources !== undefined && domain.appInfoSources !== null) {
    return normalizeAppInfoSources(domain.appInfoSources);
  }
  // Older verified domains have no saved source preference.
  const sources: ExternalAppInfoSource[] = [];
  if (domain.atstorePublishedByDeveloper === true) sources.push('atstore');
  if (domain.tokimekiVerifiedByDeveloper === true) sources.push('tokimeki');
  return sources.length ? sources : ['manual'];
}

export function getExternalAppInfoSources(domain: AppInfoSourceSelection): ExternalAppInfoSource[] {
  return getAppInfoSources(domain).filter(isExternalAppInfoSource);
}

export function getDirectoryExternalAppInfoSources(domain: AppInfoSourceSelection): ExternalAppInfoSource[] {
  const selected = new Set<ExternalAppInfoSource>(getExternalAppInfoSources(domain));
  if (domain.atstorePublishedByDeveloper === true) {
    selected.add('atstore');
  }
  return EXTERNAL_APP_INFO_SOURCES.filter((source) => selected.has(source));
}

export function sameAppInfoSources(a: readonly string[], b: readonly string[]): boolean {
  const normA = normalizeAppInfoSources(a);
  const normB = normalizeAppInfoSources(b);
  return normA.length === normB.length && normA.every((value, idx) => value === normB[idx]);
}
