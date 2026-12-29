export const APP_INFO_SOURCES = ['manual', 'atstore', 'tokimeki'] as const;
export type AppInfoSource = (typeof APP_INFO_SOURCES)[number];
export type ExternalAppInfoSource = Exclude<AppInfoSource, 'manual'>;

export function isAppInfoSource(value: unknown): value is AppInfoSource {
  return typeof value === 'string' && (APP_INFO_SOURCES as readonly string[]).includes(value);
}

export function getAppInfoSource(domain: { appInfoSource?: AppInfoSource | null }): AppInfoSource {
  return isAppInfoSource(domain.appInfoSource) ? domain.appInfoSource : 'manual';
}
