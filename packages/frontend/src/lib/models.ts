import { db, SESSION_TABLE_NAME } from "./db";
import { PutCommand, QueryCommand, DeleteCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { type AppBskyActorDefs } from "@atcute/bluesky";
import type { Handle } from "@atcute/lexicons/syntax";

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

export type AssociationWithProfile = IdentityAssociation & {
  profile?: AppBskyActorDefs.ProfileViewDetailed | null;
};

const TTL_DURATION = 60 * 60 * 24 * 365; // 365 days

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
export async function touchSession(uuid: string, preloaded?: IdentityAssociation[]) {
  const associations = preloaded ?? (await getAssociations(uuid));
  const newExpiresAt = Math.floor(Date.now() / 1000) + TTL_DURATION;
  const stale = associations.filter(
    (assoc) => (assoc.expiresAt ?? 0) < newExpiresAt - TOUCH_INTERVAL
  );

  await Promise.all(
    stale.map((assoc) => updateAssociation(uuid, assoc.did, { expiresAt: newExpiresAt }))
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

export async function getAssociations(uuid: string): Promise<IdentityAssociation[]> {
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
    })
  )) as { Items: IdentityAssociation[] };

  const items = result.Items || [];
  // Sort by sortOrder then createdAt
  return items.sort((a, b) => {
    if ((a.sortOrder ?? Infinity) !== (b.sortOrder ?? Infinity)) {
      return (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity);
    }
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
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
