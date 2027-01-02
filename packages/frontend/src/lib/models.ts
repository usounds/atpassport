import { db, SESSION_TABLE_NAME } from "./db";
import { PutCommand, QueryCommand, DeleteCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { type AppBskyActorDefs } from "@atcute/bluesky";
import type { Handle } from "@atcute/lexicons/syntax";
import type { ExpressDelay } from "./callback-redirect";
import {
  APP_CONFIRMATION_RECORD_TYPE,
  SESSION_SETTINGS_SORT_KEY,
  isAssociationRecord as isAssociationSessionRecord,
  isSessionRetainedRecord,
} from "./session-records";

export type { ExpressDelay };
export { SESSION_SETTINGS_SORT_KEY };

export interface IdentityAssociation {
  uuid: string;
  did: string;
  handle: Handle;
  pdsUrl: string;
  createdAt: string;
  expiresAt?: number; // DynamoDB TTL (Unix timestamp)
  isPrimary?: boolean;
  sortOrder?: number;
}

export interface SessionSettings {
  uuid: string;
  did: typeof SESSION_SETTINGS_SORT_KEY;
  expressLogin: boolean;
  expressTargetDid?: string;
  expressDelay?: ExpressDelay;
  expiresAt?: number;
}

export interface SessionAssociationsAndSettings {
  associations: IdentityAssociation[];
  expressLogin: boolean;
  expressTargetDid: string | null;
  expressDelay: ExpressDelay;
}

export type AssociationWithProfile = IdentityAssociation & {
  profile?: AppBskyActorDefs.ProfileViewDetailed | null;
};

const TTL_DURATION = 60 * 60 * 24 * 365; // 365 days

function isAssociationRecord(item: Record<string, unknown>): item is Record<string, unknown> & IdentityAssociation {
  return isAssociationSessionRecord(item);
}

function sortAssociations(items: IdentityAssociation[]): IdentityAssociation[] {
  return items.sort((a, b) => {
    if ((a.sortOrder ?? Infinity) !== (b.sortOrder ?? Infinity)) {
      return (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity);
    }
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

async function querySessionRecords(uuid: string, consistentRead = false): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = (await db.send(
      new QueryCommand({
        TableName: SESSION_TABLE_NAME,
        KeyConditionExpression: "#uuid = :uuid",
        ExpressionAttributeNames: {
          "#uuid": "uuid",
        },
        ExpressionAttributeValues: {
          ":uuid": uuid,
        },
        ...(consistentRead ? { ConsistentRead: true } : {}),
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    )) as { Items?: Record<string, unknown>[]; LastEvaluatedKey?: Record<string, unknown> };

    if (result.Items) items.push(...result.Items);
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return items;
}

export async function addAssociation(uuid: string, did: string, handle: Handle, pdsUrl: string) {
  const associations = await getAssociations(uuid);
  const maxSortOrder = associations.reduce((max, curr) => Math.max(max, curr.sortOrder || 0), -1);

  const item: IdentityAssociation = {
    uuid,
    did,
    handle,
    pdsUrl,
    createdAt: new Date().toISOString(),
    expiresAt: Math.floor(Date.now() / 1000) + TTL_DURATION,
    isPrimary: associations.length === 0, // Make primary if it's the first one
    sortOrder: maxSortOrder + 1,
  };

  await db.send(
    new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: item,
    })
  );
  return item;
}

// Extending retention costs one write per handle, so do it at most once a day.
const TOUCH_INTERVAL = 60 * 60 * 24;

/**
 * Pushes the handles' deletion date to 365 days from now. Called whenever the
 * session is used, so only handles unused for 365 days expire (see the terms).
 */
// Bound the write window so a delayed renewal cannot land after the confirmation expired.
const APP_CONFIRMATION_RENEWAL_GUARD_SECONDS = 60 * 5;

async function extendUnexpiredAppConfirmation(
  uuid: string,
  did: string,
  expiresAt: number,
  renewAfter: number,
) {
  try {
    await db.send(
      new UpdateCommand({
        TableName: SESSION_TABLE_NAME,
        Key: { uuid, did },
        UpdateExpression: "SET expiresAt = :expiresAt",
        ConditionExpression: "attribute_exists(did) AND expiresAt > :renewAfter",
        ExpressionAttributeValues: {
          ":expiresAt": expiresAt,
          ":renewAfter": renewAfter,
        },
      })
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") return;
    throw error;
  }
}

export async function touchSession(uuid: string, preloaded?: IdentityAssociation[]) {
  const records = preloaded ?? (await querySessionRecords(uuid));
  const now = Math.floor(Date.now() / 1000);
  const newExpiresAt = now + TTL_DURATION;
  const renewAfter = now + APP_CONFIRMATION_RENEWAL_GUARD_SECONDS;
  const stale = records.filter((record) => {
    if (!isSessionRetainedRecord(record)) return false;
    const expiresAt = (record.expiresAt as number | undefined) ?? 0;
    if (expiresAt >= newExpiresAt - TOUCH_INTERVAL) return false;
    const recordType = (record as { recordType?: unknown }).recordType;
    if (recordType === APP_CONFIRMATION_RECORD_TYPE && expiresAt <= renewAfter) return false;
    return true;
  });

  await Promise.all(
    stale.map((record) => (
      (record as { recordType?: unknown }).recordType === APP_CONFIRMATION_RECORD_TYPE
        ? extendUnexpiredAppConfirmation(uuid, record.did as string, newExpiresAt, renewAfter)
        : updateAssociation(uuid, record.did as string, { expiresAt: newExpiresAt })
    ))
  );
}

/** touchSession for request paths where a failed write must not break the request. */
export async function touchSessionSafely(uuid: string, preloaded?: IdentityAssociation[]) {
  try {
    await touchSession(uuid, preloaded);
  } catch (error) {
    console.warn("[touchSession] failed to extend handle retention:", error);
  }
}

export async function getAssociations(uuid: string, consistentRead = false): Promise<IdentityAssociation[]> {
  const records = await querySessionRecords(uuid, consistentRead);
  const associations = records.filter(isAssociationRecord);
  return sortAssociations(associations);
}

/**
 * Fetches both the registered handles and session settings in a single DynamoDB query.
 */
export async function getSessionAssociationsAndSettings(
  uuid: string,
  consistentRead = false,
): Promise<SessionAssociationsAndSettings> {
  const records = await querySessionRecords(uuid, consistentRead);
  const settings = records.find((record) => record.did === SESSION_SETTINGS_SORT_KEY);
  const associations = sortAssociations(records.filter(isAssociationRecord));
  const rawTargetDid = typeof settings?.expressTargetDid === "string" ? settings.expressTargetDid : null;
  const expressTargetDid =
    rawTargetDid && associations.some((assoc) => assoc.did === rawTargetDid)
      ? rawTargetDid
      : null;
  const expressDelay: ExpressDelay = settings?.expressDelay === "long" ? "long" : "normal";

  return {
    associations,
    expressLogin: settings?.expressLogin === true,
    expressTargetDid,
    expressDelay,
  };
}

export interface ExpressLoginSettingOptions {
  expressTargetDid?: string | null;
  expressDelay?: ExpressDelay;
}

/**
 * Persists the session's express-login preference in the existing session table.
 */
export async function updateExpressLoginSetting(
  uuid: string,
  expressLogin: boolean,
  options: ExpressLoginSettingOptions = {}
) {
  const item: SessionSettings = {
    uuid,
    did: SESSION_SETTINGS_SORT_KEY,
    expressLogin,
    ...(options.expressTargetDid ? { expressTargetDid: options.expressTargetDid } : {}),
    ...(options.expressDelay ? { expressDelay: options.expressDelay } : {}),
    expiresAt: Math.floor(Date.now() / 1000) + TTL_DURATION,
  };

  await db.send(
    new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: item,
    })
  );
}

export async function updateAssociation(uuid: string, did: string, updates: Partial<IdentityAssociation>) {
  const filteredEntries = Object.entries(updates).filter(([key]) => key !== "uuid" && key !== "did");
  if (filteredEntries.length === 0) return;

  const updateExpressionParts: string[] = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, unknown> = {};

  filteredEntries.forEach(([key, value], index) => {
    const attrName = `#attr${index}`;
    const attrVal = `:val${index}`;
    updateExpressionParts.push(`${attrName} = ${attrVal}`);
    expressionAttributeNames[attrName] = key;
    expressionAttributeValues[attrVal] = value;
  });

  await db.send(
    new UpdateCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid, did },
      UpdateExpression: `SET ${updateExpressionParts.join(", ")}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
    })
  );
}

export async function deleteAssociation(uuid: string, did: string) {
  await db.send(
    new DeleteCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid, did },
    })
  );
}

// Commit both positions together. Reject stale positions or deleted rows.
export async function swapPositions(uuid: string, first: IdentityAssociation, second: IdentityAssociation, index: number) {
  const update = (item: IdentityAssociation, position: number) => ({
    Update: {
      TableName: SESSION_TABLE_NAME,
      Key: { uuid, did: item.did },
      UpdateExpression: 'SET sortOrder = :next',
      ConditionExpression: item.sortOrder == null
        ? 'attribute_exists(did) AND attribute_not_exists(sortOrder)'
        : 'sortOrder = :current',
      ExpressionAttributeValues: {
        ':next': position,
        ...(item.sortOrder == null ? {} : { ':current': item.sortOrder }),
      },
    },
  });
  await db.send(new TransactWriteCommand({
    TransactItems: [
      update(first, second.sortOrder ?? index + 1),
      update(second, first.sortOrder ?? index),
    ],
  }));
}
