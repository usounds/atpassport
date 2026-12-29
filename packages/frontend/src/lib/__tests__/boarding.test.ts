import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const store = new Map<string, Record<string, unknown>>();

vi.mock("../db", () => ({
  SHARE_TOKENS_TABLE_NAME: "AtPassportShareTokens",
  db: {
    send: vi.fn(async (cmd: unknown) => {
      if (cmd instanceof PutCommand) {
        const item = cmd.input.Item as Record<string, unknown>;
        store.set(String(item.token), { ...item });
        return {};
      }
      if (cmd instanceof GetCommand) {
        const key = String(cmd.input.Key?.token);
        const item = store.get(key);
        return { Item: item ? { ...item } : undefined };
      }
      if (cmd instanceof DeleteCommand) {
        const key = String(cmd.input.Key?.token);
        const item = store.get(key);
        const expectedOrigin = cmd.input.ExpressionAttributeValues?.[":origin"];
        if (!item || (expectedOrigin !== undefined && item.targetOrigin !== expectedOrigin)) {
          throw Object.assign(new Error("Conditional check failed"), {
            name: "ConditionalCheckFailedException",
          });
        }
        store.delete(key);
        return { Attributes: { ...item } };
      }
      return {};
    }),
  },
}));

import {
  BOARDING_TOKEN_PREFIX,
  createBoardingTicket,
  redeemBoardingTicket,
} from "../boarding";

describe("boarding tickets", () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T05:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates and atomically redeems a ticket once for the matching origin", async () => {
    const { ticket, expiresAt } = await createBoardingTicket({
      sessionUuid: "sess-1",
      did: "did:plc:alice",
      username: "alice.bsky.social",
      targetDomain: "skyblur.uk",
      targetOrigin: "https://skyblur.uk",
      boardingUrl: "https://skyblur.uk/callback",
      mode: "postmessage",
    });

    expect(expiresAt).toBe(Math.floor(Date.now() / 1000) + 60);
    expect(store.has(`${BOARDING_TOKEN_PREFIX}${ticket}`)).toBe(true);

    // Wrong origin cannot redeem
    await expect(redeemBoardingTicket(ticket, "https://evil.example")).resolves.toBeNull();

    // First redeem succeeds and consumes ticket
    await expect(redeemBoardingTicket(ticket, "https://skyblur.uk")).resolves.toEqual({
      username: "alice.bsky.social",
      did: "did:plc:alice",
    });

    // Second redeem fails
    await expect(redeemBoardingTicket(ticket, "https://skyblur.uk")).resolves.toBeNull();
  });

  it("rejects expired tickets even if DynamoDB TTL has not deleted them yet", async () => {
    const { ticket } = await createBoardingTicket({
      sessionUuid: "sess-1",
      did: "did:plc:alice",
      username: "alice.bsky.social",
      targetDomain: "skyblur.uk",
      targetOrigin: "https://skyblur.uk",
      boardingUrl: "https://skyblur.uk/callback",
      mode: "post",
    });

    vi.advanceTimersByTime(61_000);
    await expect(redeemBoardingTicket(ticket, "https://skyblur.uk")).resolves.toBeNull();
  });

  it("rejects malformed tickets", async () => {
    await expect(redeemBoardingTicket("short", "https://skyblur.uk")).resolves.toBeNull();
  });
});
