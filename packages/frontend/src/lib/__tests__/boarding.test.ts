import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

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
      if (cmd instanceof DeleteCommand) {
        const key = String(cmd.input.Key?.token);
        const item = store.get(key);
        if (!item) {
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
  BOARDING_INTENT_PREFIX,
  consumeBoardingIntent,
  createBoardingIntent,
} from "../boarding";

describe("boarding intents", () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T05:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates and atomically consumes a single-use intent for the matching session and target", async () => {
    const { expiresAt } = await createBoardingIntent({
      sessionUuid: "sess-1",
      targetKey: "Skyblur.UK",
      did: "did:plc:alice",
      handle: "alice.bsky.social",
      pdsUrl: "https://bsky.social",
    });

    expect(expiresAt).toBe(Math.floor(Date.now() / 1000) + 60);
    expect(store.has(`${BOARDING_INTENT_PREFIX}sess-1#skyblur.uk`)).toBe(true);

    // Wrong session or wrong target cannot consume
    await expect(consumeBoardingIntent("sess-2", "skyblur.uk")).resolves.toBeNull();
    await expect(consumeBoardingIntent("sess-1", "other.example")).resolves.toBeNull();

    // First matching consume succeeds and removes the record
    await expect(consumeBoardingIntent("sess-1", "skyblur.uk")).resolves.toEqual({
      did: "did:plc:alice",
      handle: "alice.bsky.social",
      pdsUrl: "https://bsky.social",
    });

    // Second consume fails
    await expect(consumeBoardingIntent("sess-1", "skyblur.uk")).resolves.toBeNull();
  });

  it("rejects expired intents even if DynamoDB TTL has not deleted them yet", async () => {
    await createBoardingIntent({
      sessionUuid: "sess-1",
      targetKey: "skyblur.uk",
      did: "did:plc:alice",
      handle: "alice.bsky.social",
      pdsUrl: "https://bsky.social",
    });

    vi.advanceTimersByTime(61_000);
    await expect(consumeBoardingIntent("sess-1", "skyblur.uk")).resolves.toBeNull();
  });

  it("returns null when sessionUuid or targetKey is empty", async () => {
    await expect(consumeBoardingIntent("", "skyblur.uk")).resolves.toBeNull();
    await expect(consumeBoardingIntent("sess-1", "")).resolves.toBeNull();
  });
});
