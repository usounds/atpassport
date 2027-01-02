export const SESSION_SETTINGS_SORT_KEY = "__settings__";
export const APP_CONFIRMATION_SORT_KEY_PREFIX = "__app_confirmation__:";
export const BOARDING_TOKEN_SORT_KEY_PREFIX = "__boarding_token__:";

export const APP_CONFIRMATION_RECORD_TYPE = "app_confirmation";
export const BOARDING_TOKEN_RECORD_TYPE = "boarding_token";

type SessionRecordLike = { did?: unknown; recordType?: unknown };

/** Internal session records must never be exposed as user-associated handles. */
export function isAssociationRecord(item: SessionRecordLike): boolean {
  if (typeof item.did !== "string" || item.did === SESSION_SETTINGS_SORT_KEY) return false;
  if (item.recordType !== undefined && item.recordType !== "association") return false;
  return !item.did.startsWith(APP_CONFIRMATION_SORT_KEY_PREFIX)
    && !item.did.startsWith(BOARDING_TOKEN_SORT_KEY_PREFIX);
}

/** Session usage may extend retained records, but must not extend one-time tokens. */
export function isSessionRetainedRecord(item: SessionRecordLike): boolean {
  if (item.did === SESSION_SETTINGS_SORT_KEY || isAssociationRecord(item)) return true;
  return item.recordType === APP_CONFIRMATION_RECORD_TYPE;
}
