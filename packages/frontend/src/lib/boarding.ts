import crypto from "node:crypto";
import { db, SHARE_TOKENS_TABLE_NAME } from "./db";
import { PutCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import type { BoardingMode } from "./oauth-client-metadata-fetch";

export const BOARDING_TOKEN_PREFIX = "BOARDING#";
export const BOARDING_TICKET_TTL_SECONDS = 60;

const TICKET_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export interface BoardingTicketRecord {
  token: string;
  sessionUuid: string;
  did: string;
  username: string;
  targetDomain: string;
  targetOrigin: string;
  boardingUrl: string;
  mode: BoardingMode;
  expiresAt: number;
}

export function isValidBoardingTicketFormat(ticket: unknown): ticket is string {
  return typeof ticket === "string" && TICKET_PATTERN.test(ticket);
}

export async function createBoardingTicket(params: {
  sessionUuid: string;
  did: string;
  username: string;
  targetDomain: string;
  targetOrigin: string;
  boardingUrl: string;
  mode: BoardingMode;
}): Promise<{ ticket: string; expiresAt: number }> {
  const ticket = crypto.randomBytes(32).toString("base64url");
  const expiresAt = Math.floor(Date.now() / 1000) + BOARDING_TICKET_TTL_SECONDS;

  const item: BoardingTicketRecord = {
    token: `${BOARDING_TOKEN_PREFIX}${ticket}`,
    sessionUuid: params.sessionUuid,
    did: params.did,
    username: params.username,
    targetDomain: params.targetDomain.toLowerCase(),
    targetOrigin: params.targetOrigin,
    boardingUrl: params.boardingUrl,
    mode: params.mode,
    expiresAt,
  };

  await db.send(
    new PutCommand({
      TableName: SHARE_TOKENS_TABLE_NAME,
      Item: item,
    }),
  );

  return { ticket, expiresAt };
}

export async function redeemBoardingTicket(
  ticket: string,
  origin: string,
): Promise<{ username: string; did: string } | null> {
  if (!isValidBoardingTicketFormat(ticket) || !origin) {
    return null;
  }

  try {
    const result = (await db.send(
      new DeleteCommand({
        TableName: SHARE_TOKENS_TABLE_NAME,
        Key: { token: `${BOARDING_TOKEN_PREFIX}${ticket}` },
        ConditionExpression: "attribute_exists(#t) AND targetOrigin = :origin",
        ExpressionAttributeNames: { "#t": "token" },
        ExpressionAttributeValues: { ":origin": origin },
        ReturnValues: "ALL_OLD",
      }),
    )) as { Attributes?: BoardingTicketRecord };

    const item = result.Attributes;
    if (!item) return null;

    // DynamoDB TTL deletion is eventually consistent; always verify expiration explicitly.
    if (item.expiresAt <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      username: item.username,
      did: item.did,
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
