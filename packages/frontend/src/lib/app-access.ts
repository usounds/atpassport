import { createHash, randomBytes } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, SESSION_TABLE_NAME } from "./db";
import { hasReservedBoardingParam } from "./boarding-url";
import { isAllowedCallbackUrl } from "./callback-url";
import { getVerifiedDomainFromDb } from "./security";
import {
  APP_CONFIRMATION_RECORD_TYPE,
  APP_CONFIRMATION_SORT_KEY_PREFIX,
  BOARDING_TOKEN_RECORD_TYPE,
  BOARDING_TOKEN_SORT_KEY_PREFIX,
} from "./session-records";

const SESSION_RECORD_TTL_SECONDS = 60 * 60 * 24 * 365;
export const BOARDING_TOKEN_TTL_SECONDS = 60 * 5;
const BOARDING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface AppAccessConfirmation {
  appOrigin: string;
  confirmedAt: string;
}

interface AppAccessConfirmationRecord extends AppAccessConfirmation {
  uuid: string;
  did: string;
  recordType: typeof APP_CONFIRMATION_RECORD_TYPE;
  expiresAt: number;
}

export interface BoardingTokenConsumption {
  targetDid: string;
  registeredCallbackUrl: string;
  appOrigin: string;
}

interface BoardingTokenRecord extends BoardingTokenConsumption {
  uuid: string;
  did: string;
  recordType: typeof BOARDING_TOKEN_RECORD_TYPE;
  registeredDomain: string;
  expiresAt: number;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** URL.origin normalizes scheme, hostname case, IDNs, and default ports. */
export function normalizeAppOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function normalizeRegisteredCallbackUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (
      !isAllowedCallbackUrl(url.href)
      || !normalizeAppOrigin(url.href)
      || url.username
      || url.password
      || url.hash
      || hasReservedBoardingParam(url)
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

/**
 * A direct-login callback must retain the registered origin, path, and every
 * registered query value. Additional non-reserved custom query parameters are
 * allowed for compatibility with @atpassport/client.
 */
export function isRegisteredCallbackUrl(callback: string, registeredCallback: string): boolean {
  try {
    const actual = new URL(callback);
    const registeredHref = normalizeRegisteredCallbackUrl(registeredCallback);
    if (!registeredHref) return false;
    const registered = new URL(registeredHref);

    if (
      normalizeAppOrigin(actual.href) !== normalizeAppOrigin(registered.href)
      || actual.pathname !== registered.pathname
      || actual.username
      || actual.password
      || actual.hash
      || hasReservedBoardingParam(actual)
    ) {
      return false;
    }

    const registeredKeys = new Set<string>();
    registered.searchParams.forEach((_value, key) => registeredKeys.add(key));
    for (const key of registeredKeys) {
      const expected = registered.searchParams.getAll(key);
      const received = actual.searchParams.getAll(key);
      if (expected.length !== received.length || expected.some((value, index) => received[index] !== value)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function getAppAccessConfirmation(
  uuid: string,
  rawAppOrigin: string,
): Promise<AppAccessConfirmation | null> {
  const appOrigin = normalizeAppOrigin(rawAppOrigin);
  if (!appOrigin) return null;

  const result = await db.send(new GetCommand({
    TableName: SESSION_TABLE_NAME,
    Key: { uuid, did: `${APP_CONFIRMATION_SORT_KEY_PREFIX}${digest(appOrigin)}` },
    ConsistentRead: true,
  })) as { Item?: AppAccessConfirmationRecord };
  const item = result.Item;
  if (
    !item
    || item.recordType !== APP_CONFIRMATION_RECORD_TYPE
    || item.appOrigin !== appOrigin
    || typeof item.confirmedAt !== "string"
    || !item.confirmedAt
    || typeof item.expiresAt !== "number"
    || item.expiresAt <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }

  return { appOrigin, confirmedAt: item.confirmedAt };
}

export async function isAppAccessConfirmed(uuid: string, rawAppOrigin: string): Promise<boolean> {
  return (await getAppAccessConfirmation(uuid, rawAppOrigin)) !== null;
}

export async function confirmAppAccess(uuid: string, rawAppOrigin: string): Promise<AppAccessConfirmation> {
  const appOrigin = normalizeAppOrigin(rawAppOrigin);
  if (!appOrigin) throw new Error("Invalid app origin");
  const confirmedAt = new Date().toISOString();
  const item: AppAccessConfirmationRecord = {
    uuid,
    did: `${APP_CONFIRMATION_SORT_KEY_PREFIX}${digest(appOrigin)}`,
    recordType: APP_CONFIRMATION_RECORD_TYPE,
    appOrigin,
    confirmedAt,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_RECORD_TTL_SECONDS,
  };

  await db.send(new PutCommand({
    TableName: SESSION_TABLE_NAME,
    Item: item,
  }));
  return { appOrigin, confirmedAt };
}

export async function createBoardingToken(
  uuid: string,
  targetDid: string,
  rawRegisteredCallbackUrl: string,
  rawRegisteredDomain: string,
): Promise<string> {
  const registeredCallbackUrl = normalizeRegisteredCallbackUrl(rawRegisteredCallbackUrl);
  const appOrigin = normalizeAppOrigin(registeredCallbackUrl ?? "");
  const registeredDomain = typeof rawRegisteredDomain === "string" ? rawRegisteredDomain.trim().toLowerCase() : "";
  if (!registeredCallbackUrl || !appOrigin || !registeredDomain) {
    throw new Error("Invalid registered callback URL");
  }

  const token = randomBytes(32).toString("base64url");
  const item: BoardingTokenRecord = {
    uuid,
    did: `${BOARDING_TOKEN_SORT_KEY_PREFIX}${digest(token)}`,
    recordType: BOARDING_TOKEN_RECORD_TYPE,
    targetDid,
    registeredCallbackUrl,
    appOrigin,
    registeredDomain,
    expiresAt: Math.floor(Date.now() / 1000) + BOARDING_TOKEN_TTL_SECONDS,
  };
  await db.send(new PutCommand({
    TableName: SESSION_TABLE_NAME,
    Item: item,
  }));
  return token;
}

/** Validates all caller-controlled bindings before atomically consuming the token. */
export async function consumeBoardingToken({
  uuid,
  token,
  targetDid,
  callback,
  registeredCallbackUrl: rawRegisteredCallbackUrl,
}: {
  uuid: string;
  token: string;
  targetDid: string;
  callback: string;
  registeredCallbackUrl?: string;
}): Promise<BoardingTokenConsumption | null> {
  if (!BOARDING_TOKEN_PATTERN.test(token)) return null;

  let registeredCallbackUrl: string | null;
  if (rawRegisteredCallbackUrl !== undefined) {
    registeredCallbackUrl = normalizeRegisteredCallbackUrl(rawRegisteredCallbackUrl);
    if (!registeredCallbackUrl || !isRegisteredCallbackUrl(callback, registeredCallbackUrl)) {
      return null;
    }
  } else {
    // Some registered apps (notably localhost/loopback development clients) cannot
    // be discovered from the callback hostname alone. The token record stores the
    // registered callback URL, so load it first and validate the same bindings.
    const now = Math.floor(Date.now() / 1000);
    const stored = await db.send(new GetCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid, did: `${BOARDING_TOKEN_SORT_KEY_PREFIX}${digest(token)}` },
      ConsistentRead: true,
    })) as { Item?: BoardingTokenRecord };
    const item = stored.Item;
    if (
      !item
      || item.recordType !== BOARDING_TOKEN_RECORD_TYPE
      || item.targetDid !== targetDid
      || typeof item.registeredCallbackUrl !== "string"
      || typeof item.registeredDomain !== "string"
      || !item.registeredDomain
      || typeof item.expiresAt !== "number"
      || item.expiresAt <= now
    ) {
      return null;
    }
    registeredCallbackUrl = normalizeRegisteredCallbackUrl(item.registeredCallbackUrl);
    if (!registeredCallbackUrl || !isRegisteredCallbackUrl(callback, registeredCallbackUrl)) {
      return null;
    }
    const storedOrigin = normalizeAppOrigin(registeredCallbackUrl);
    if (!storedOrigin || item.appOrigin !== storedOrigin) {
      return null;
    }
    const registration = await getVerifiedDomainFromDb(item.registeredDomain);
    const activeCallback = registration?.status === "approved" && registration.boardingUrl
      ? normalizeRegisteredCallbackUrl(registration.boardingUrl)
      : null;
    if (!activeCallback || activeCallback !== registeredCallbackUrl) {
      return null;
    }
  }

  if (!registeredCallbackUrl) return null;
  const appOrigin = normalizeAppOrigin(registeredCallbackUrl);
  if (!appOrigin) return null;

  try {
    const result = await db.send(new DeleteCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid, did: `${BOARDING_TOKEN_SORT_KEY_PREFIX}${digest(token)}` },
      ConditionExpression: "attribute_exists(did) AND recordType = :recordType AND targetDid = :targetDid AND registeredCallbackUrl = :registeredCallbackUrl AND appOrigin = :appOrigin AND expiresAt > :now",
      ExpressionAttributeValues: {
        ":recordType": BOARDING_TOKEN_RECORD_TYPE,
        ":targetDid": targetDid,
        ":registeredCallbackUrl": registeredCallbackUrl,
        ":appOrigin": appOrigin,
        ":now": Math.floor(Date.now() / 1000),
      },
      ReturnValues: "ALL_OLD",
    })) as { Attributes?: BoardingTokenRecord };
    const item = result.Attributes;
    if (
      !item
      || item.recordType !== BOARDING_TOKEN_RECORD_TYPE
      || item.targetDid !== targetDid
      || item.registeredCallbackUrl !== registeredCallbackUrl
      || item.appOrigin !== appOrigin
      || item.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { targetDid, registeredCallbackUrl, appOrigin };
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") return null;
    throw error;
  }
}
