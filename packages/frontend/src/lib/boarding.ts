import { db, SHARE_TOKENS_TABLE_NAME } from "./db";
import { PutCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";

export const BOARDING_INTENT_PREFIX = "BOARDING_INTENT#";
export const BOARDING_INTENT_TTL_SECONDS = 60;

export interface BoardingIntentRecord {
  token: string;
  sessionUuid: string;
  targetKey: string;
  did: string;
  handle: string;
  pdsUrl: string;
  expiresAt: number;
}

function buildIntentToken(sessionUuid: string, targetKey: string): string {
  return `${BOARDING_INTENT_PREFIX}${sessionUuid}#${targetKey.toLowerCase()}`;
}

export async function createBoardingIntent(params: {
  sessionUuid: string;
  targetKey: string;
  did: string;
  handle: string;
  pdsUrl: string;
}): Promise<{ expiresAt: number }> {
  const normalizedTargetKey = params.targetKey.toLowerCase();
  const expiresAt = Math.floor(Date.now() / 1000) + BOARDING_INTENT_TTL_SECONDS;

  const item: BoardingIntentRecord = {
    token: buildIntentToken(params.sessionUuid, normalizedTargetKey),
    sessionUuid: params.sessionUuid,
    targetKey: normalizedTargetKey,
    did: params.did,
    handle: params.handle,
    pdsUrl: params.pdsUrl,
    expiresAt,
  };

  await db.send(
    new PutCommand({
      TableName: SHARE_TOKENS_TABLE_NAME,
      Item: item,
    }),
  );

  return { expiresAt };
}

export async function consumeBoardingIntent(
  sessionUuid: string,
  targetKey: string,
): Promise<{ did: string; handle: string; pdsUrl: string } | null> {
  if (!sessionUuid || !targetKey) {
    return null;
  }

  try {
    const result = (await db.send(
      new DeleteCommand({
        TableName: SHARE_TOKENS_TABLE_NAME,
        Key: { token: buildIntentToken(sessionUuid, targetKey) },
        ConditionExpression: "attribute_exists(#t)",
        ExpressionAttributeNames: { "#t": "token" },
        ReturnValues: "ALL_OLD",
      }),
    )) as { Attributes?: BoardingIntentRecord };

    const item = result.Attributes;
    if (!item || item.sessionUuid !== sessionUuid) return null;

    // DynamoDB TTL deletion is eventually consistent; always verify expiration explicitly.
    if (item.expiresAt <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      did: item.did,
      handle: item.handle,
      pdsUrl: item.pdsUrl,
    };
  } catch (error: unknown) {
    const name =
      typeof error === "object" && error !== null && "name" in error
        ? String((error as { name?: unknown }).name)
        : "";
    if (name === "ConditionalCheckFailedException") {
      return null;
    }
    throw error;
  }
}
