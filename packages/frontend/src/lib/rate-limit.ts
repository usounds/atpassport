import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { Resource } from "sst";
import { db } from "./db";

/**
 * Header that carries the viewer IP. The CloudFront viewer-request function
 * (sst.config.ts) overwrites it with `event.viewer.ip`, so clients cannot
 * choose its value, unlike `x-forwarded-for`.
 */
export const CLIENT_IP_HEADER = "x-atpassport-client-ip";

export const RATE_LIMIT_TABLE_NAME =
  process.env.RATE_LIMIT_TABLE_NAME ||
  (typeof Resource !== "undefined" && "AtPassportRateLimits" in Resource
    ? Resource.AtPassportRateLimits.name
    : "AtPassportRateLimits");

let warnedMissingClientIp = false;

/**
 * Returns the client IP to rate-limit on.
 * Outside CloudFront (local development) it falls back to the first
 * `x-forwarded-for` entry, which the client controls.
 */
export function getClientIp(headers: Pick<Headers, "get">): string {
  const trusted = headers.get(CLIENT_IP_HEADER)?.trim();
  if (trusted) return trusted;

  if (process.env.NODE_ENV === "production" && !warnedMissingClientIp) {
    warnedMissingClientIp = true;
    console.warn("[rate-limit] %s is missing; falling back to x-forwarded-for", CLIENT_IP_HEADER);
  }
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
}

/** Uses DynamoDB only where it exists; tests and local dev count in memory. */
function shouldUseDynamoDb(): boolean {
  return process.env.NODE_ENV === "production" || Boolean(process.env.USE_AWS_REAL_DB);
}

/**
 * Fixed-window rate limiter shared by every server instance (DynamoDB).
 * Fails open if DynamoDB is unavailable, so an outage there does not lock
 * every user out.
 *
 * @param key what to limit, e.g. `action:register:ip:<ip>`
 * @param limit requests allowed per window
 * @param windowMs window length in milliseconds
 * @returns true when the request should be rejected
 */
export async function isRateLimited(key: string, limit: number = 5, windowMs: number = 60000): Promise<boolean> {
  if (!shouldUseDynamoDb()) return isRateLimitedInMemory(key, limit, windowMs);

  const now = Date.now();
  const windowStart = now - (now % windowMs);
  try {
    const result = await db.send<{ Attributes?: { hits?: number } }>(
      new UpdateCommand({
        TableName: RATE_LIMIT_TABLE_NAME,
        Key: { key: `${key}#${windowStart}` },
        UpdateExpression: "ADD #hits :one SET expiresAt = if_not_exists(expiresAt, :expiresAt)",
        ExpressionAttributeNames: { "#hits": "hits" },
        ExpressionAttributeValues: {
          ":one": 1,
          // Keep the item a little longer than the window; TTL deletion is lazy anyway.
          ":expiresAt": Math.ceil((windowStart + windowMs * 2) / 1000),
        },
        ReturnValues: "UPDATED_NEW",
      }),
    );
    return (result.Attributes?.hits ?? 0) > limit;
  } catch (error) {
    console.error("[rate-limit] DynamoDB failed; allowing the request:", error);
    return false;
  }
}

const rateLimitMap = new Map<string, { count: number; lastRequest: number }>();

/** In-memory limiter for tests and local development (per process). */
function isRateLimitedInMemory(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const userData = rateLimitMap.get(key);

  if (rateLimitMap.size > 1000) {
    for (const [k, value] of rateLimitMap.entries()) {
      if (now - value.lastRequest > windowMs * 2) {
        rateLimitMap.delete(k);
      }
    }
  }

  if (!userData || now - userData.lastRequest > windowMs) {
    rateLimitMap.set(key, { count: 1, lastRequest: now });
    return false;
  }

  if (userData.count >= limit) {
    return true;
  }

  userData.count += 1;
  userData.lastRequest = now;
  return false;
}

/**
 * テスト用: レート制限マップをクリアします。
 */
export function resetRateLimit(): void {
  rateLimitMap.clear();
  warnedMissingClientIp = false;
}
