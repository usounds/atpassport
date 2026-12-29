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

export function getAppInfoSources(domain: { appInfoSources?: readonly string[] | null }): AppInfoSource[] {
  return normalizeAppInfoSources(domain.appInfoSources);
}

export function getExternalAppInfoSources(domain: { appInfoSources?: readonly string[] | null }): ExternalAppInfoSource[] {
  return getAppInfoSources(domain).filter(isExternalAppInfoSource);
}

export function sameAppInfoSources(a: readonly string[], b: readonly string[]): boolean {
  const normA = normalizeAppInfoSources(a);
  const normB = normalizeAppInfoSources(b);
  return normA.length === normB.length && normA.every((value, idx) => value === normB[idx]);
}
