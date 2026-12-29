export const DOMAIN_CATEGORIES = ["social", "blog", "media", "tools", "other"] as const;
export type DomainCategory = (typeof DOMAIN_CATEGORIES)[number];

export const MAX_APP_NAME_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 600;
export const MAX_FULL_DESCRIPTION_LENGTH = 600;
export const MAX_VERIFIED_URL_LENGTH = 2048;
