import { beforeEach, describe, expect, it, vi } from "vitest";
import { GetCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { db } from "../db";
import {
  BOARDING_TOKEN_TTL_SECONDS,
  confirmAppAccess,
  consumeBoardingToken,
  createBoardingToken,
  getAppAccessConfirmation,
  isAppAccessConfirmed,
  isRegisteredCallbackUrl,
  normalizeAppOrigin,
} from "../app-access";

vi.mock("../db", () => ({
  db: { send: vi.fn() },
  SESSION_TABLE_NAME: "test-sessions",
  VERIFIED_DOMAINS_TABLE_NAME: "test-verified-domains",
}));

describe("app access confirmation and boarding tokens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("normalizes scheme, host, and port without collapsing distinct origins", () => {
    expect(normalizeAppOrigin("HTTPS://APP.EXAMPLE:443/path?q=1")).toBe("https://app.example");
    expect(normalizeAppOrigin("http://127.0.0.1:4199/callback")).toBe("http://127.0.0.1:4199");
    expect(normalizeAppOrigin("https://app.example:444/callback")).toBe("https://app.example:444");
    expect(normalizeAppOrigin("https://sub.app.example/callback")).not.toBe("https://app.example");
    expect(normalizeAppOrigin("ftp://app.example/resource")).toBeNull();
  });

  it("matches registered callback origin, path, and query while allowing custom params", () => {
    const registered = "https://app.example/callback?from=directory&from=sso";
    expect(isRegisteredCallbackUrl(
      "https://app.example/callback?from=directory&from=sso&returnTo=%2Fhome",
      registered,
    )).toBe(true);
    expect(isRegisteredCallbackUrl("https://app.example/other?from=directory&from=sso", registered)).toBe(false);
    expect(isRegisteredCallbackUrl("https://evil.example/callback?from=directory&from=sso", registered)).toBe(false);
    expect(isRegisteredCallbackUrl("https://app.example/callback?from=directory", registered)).toBe(false);
    expect(isRegisteredCallbackUrl(
      "https://app.example/callback?from=sso&from=directory",
      registered,
    )).toBe(false);
    expect(isRegisteredCallbackUrl(
      "https://app.example/callback?from=directory&from=sso&boarding_token=forged",
      registered,
    )).toBe(false);
  });

  it("stores confirmedAt under session UUID and the normalized app origin", async () => {
    vi.mocked(db.send).mockResolvedValue({});
    const confirmation = await confirmAppAccess("session-1", "https://APP.example:443/path");

    expect(confirmation.appOrigin).toBe("https://app.example");
    expect(new Date(confirmation.confirmedAt).toISOString()).toBe(confirmation.confirmedAt);
    const command = vi.mocked(db.send).mock.calls[0][0] as PutCommand;
    expect(command).toBeInstanceOf(PutCommand);
    expect((command.input as Record<string, unknown>).Key).toBeUndefined();
    expect(command.input.Item).toMatchObject({
      uuid: "session-1",
      recordType: "app_confirmation",
      appOrigin: "https://app.example",
      confirmedAt: confirmation.confirmedAt,
    });
    expect((command.input.Item as { did: string }).did).toMatch(/^__app_confirmation__:[a-f0-9]{64}$/);
    expect((command.input.Item as { expiresAt: number }).expiresAt).toBeGreaterThan(Date.now() / 1000);
  });

  it("uses independent keys for different origins and sessions", async () => {
    vi.mocked(db.send).mockResolvedValue({});
    await confirmAppAccess("session-1", "https://app.example");
    await confirmAppAccess("session-1", "https://app.example:444");
    await confirmAppAccess("session-2", "https://app.example");

    const items = vi.mocked(db.send).mock.calls.map(([command]) => (command as PutCommand).input.Item as {
      uuid: string;
      did: string;
    });
    expect(new Set(items.map((item) => `${item.uuid}|${item.did}`)).size).toBe(3);
  });

  it("returns valid confirmation and rejects expired or origin-mismatched records", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const now = Math.floor(Date.now() / 1000);
    const item = {
      uuid: "session-1",
      did: "__app_confirmation__:hash",
      recordType: "app_confirmation",
      appOrigin: "https://app.example",
      confirmedAt: "2025-12-31T00:00:00.000Z",
      expiresAt: now + 10,
    };
    vi.mocked(db.send).mockResolvedValue({ Item: item });

    await expect(getAppAccessConfirmation("session-1", "https://app.example")).resolves.toEqual({
      appOrigin: "https://app.example",
      confirmedAt: item.confirmedAt,
    });
    expect(vi.mocked(db.send).mock.calls[0][0]).toBeInstanceOf(GetCommand);

    vi.mocked(db.send).mockResolvedValue({ Item: { ...item, expiresAt: now } });
    await expect(isAppAccessConfirmed("session-1", "https://app.example")).resolves.toBe(false);
    vi.mocked(db.send).mockResolvedValue({ Item: { ...item, appOrigin: "https://evil.example" } });
    await expect(isAppAccessConfirmed("session-1", "https://app.example")).resolves.toBe(false);
  });

  const target = {
    targetHandle: "alice.bsky.social",
    targetPdsUrl: "https://bsky.social",
  };

  it("creates a five-minute token bound to session, DID, and registered callback only while the registration is active", async () => {
    vi.mocked(db.send).mockResolvedValue({});
    const token = await createBoardingToken(
      "session-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "https://app.example/callback?from=directory",
      "app.example",
    );

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const transaction = vi.mocked(db.send).mock.calls[0][0] as TransactWriteCommand;
    expect(transaction).toBeInstanceOf(TransactWriteCommand);
    const conditionCheck = transaction.input.TransactItems?.[0]?.ConditionCheck;
    expect(conditionCheck).toMatchObject({
      TableName: "test-verified-domains",
      Key: { domain: "app.example" },
    });
    expect(conditionCheck?.ConditionExpression).toContain("#status = :approved");
    expect(conditionCheck?.ConditionExpression).toContain("boardingUrl = :registeredCallbackUrl");
    const associationCheck = transaction.input.TransactItems?.[1]?.ConditionCheck;
    expect(associationCheck).toMatchObject({
      TableName: "test-sessions",
      Key: { uuid: "session-1", did: "did:plc:alice" },
    });
    expect(associationCheck?.ConditionExpression).toContain("attribute_exists(did)");
    expect(associationCheck?.ConditionExpression).toContain("handle = :targetHandle");
    expect(associationCheck?.ConditionExpression).toContain("pdsUrl = :targetPdsUrl");
    const put = transaction.input.TransactItems?.[2]?.Put;
    expect(put?.ConditionExpression).toBe("attribute_not_exists(did)");
    expect(put?.Item).toMatchObject({
      uuid: "session-1",
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl: "https://app.example/callback?from=directory",
      appOrigin: "https://app.example",
      registeredDomain: "app.example",
    });
    const item = put?.Item as { did: string; expiresAt: number };
    expect(item.did).toMatch(/^__boarding_token__:[a-f0-9]{64}$/);
    expect(item.expiresAt - Math.floor(Date.now() / 1000)).toBe(BOARDING_TOKEN_TTL_SECONDS);

    vi.mocked(db.send).mockReset();
    vi.mocked(db.send).mockRejectedValueOnce(Object.assign(new Error("revoked"), {
      name: "TransactionCanceledException",
    }));
    await expect(createBoardingToken(
      "session-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "https://app.example/callback",
      "app.example",
    )).resolves.toBeNull();
  });

  function verifiedRegistration(domain: string, boardingUrl: string) {
    return {
      domain,
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl,
    };
  }

  function boardingTokenRecord(overrides: Record<string, unknown> = {}) {
    return {
      uuid: "session-1",
      did: `__boarding_token__:${"0".repeat(64)}`,
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl: "https://app.example/callback",
      appOrigin: "https://app.example",
      registeredDomain: "app.example",
      expiresAt: Math.floor(Date.now() / 1000) + 100,
      ...overrides,
    };
  }

  it("atomically consumes a valid token once after checking its exact registration", async () => {
    const token = "a".repeat(43);
    const registeredCallbackUrl = "https://app.example/callback?from=directory";
    const record = boardingTokenRecord({ registeredCallbackUrl });
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce({ Item: verifiedRegistration("app.example", registeredCallbackUrl) })
      .mockResolvedValueOnce({});

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      ...target,
      callback: "https://app.example/callback?from=directory&returnTo=%2Fhome",
    })).resolves.toEqual({
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "https://app.example",
    });

    expect(vi.mocked(db.send).mock.calls[0][0]).toBeInstanceOf(GetCommand);
    expect(vi.mocked(db.send).mock.calls[1][0]).toBeInstanceOf(GetCommand);
    expect((vi.mocked(db.send).mock.calls[1][0] as GetCommand).input).toMatchObject({
      TableName: "test-verified-domains",
      Key: { domain: "app.example" },
      ConsistentRead: true,
    });
    const transaction = vi.mocked(db.send).mock.calls[2][0] as TransactWriteCommand;
    expect(transaction).toBeInstanceOf(TransactWriteCommand);
    const conditionCheck = transaction.input.TransactItems?.[0]?.ConditionCheck;
    expect(conditionCheck).toMatchObject({
      TableName: "test-verified-domains",
      Key: { domain: "app.example" },
    });
    expect(conditionCheck?.ConditionExpression).toContain("#status = :approved");
    expect(conditionCheck?.ConditionExpression).toContain("boardingUrl = :registeredCallbackUrl");
    const associationCheck = transaction.input.TransactItems?.[1]?.ConditionCheck;
    expect(associationCheck).toMatchObject({
      TableName: "test-sessions",
      Key: { uuid: "session-1", did: "did:plc:alice" },
    });
    expect(associationCheck?.ConditionExpression).toContain("attribute_exists(did)");
    expect(associationCheck?.ConditionExpression).toContain("handle = :targetHandle");
    expect(associationCheck?.ConditionExpression).toContain("pdsUrl = :targetPdsUrl");
    const deletion = transaction.input.TransactItems?.[2]?.Delete;
    expect(deletion?.ConditionExpression).toContain("recordType = :recordType");
    expect(deletion?.ConditionExpression).toContain("targetDid = :targetDid");
    expect(deletion?.ConditionExpression).toContain("registeredCallbackUrl = :registeredCallbackUrl");
    expect(deletion?.ConditionExpression).toContain("registeredDomain = :registeredDomain");
    expect(deletion?.ConditionExpression).toContain("expiresAt > :now");

    vi.mocked(db.send).mockReset();
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce({ Item: verifiedRegistration("app.example", registeredCallbackUrl) })
      .mockRejectedValueOnce(Object.assign(new Error("used"), {
        name: "TransactionCanceledException",
      }));
    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      ...target,
      callback: "https://app.example/callback?from=directory",
    })).resolves.toBeNull();
  });

  it("rejects modified callbacks, wrong DIDs, expired tokens, and malformed tokens", async () => {
    const token = "b".repeat(43);
    const base = {
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      ...target,
      callback: "https://app.example/callback",
    };
    const record = boardingTokenRecord();

    vi.mocked(db.send).mockResolvedValueOnce({ Item: record });
    await expect(consumeBoardingToken({ ...base, callback: "https://app.example/modified" })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledOnce();

    vi.mocked(db.send).mockReset();
    vi.mocked(db.send).mockResolvedValueOnce({ Item: record });
    await expect(consumeBoardingToken({ ...base, targetDid: "did:plc:other" })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledOnce();

    vi.mocked(db.send).mockReset();
    vi.mocked(db.send).mockResolvedValueOnce({
      Item: boardingTokenRecord({ expiresAt: Math.floor(Date.now() / 1000) - 1 }),
    });
    await expect(consumeBoardingToken(base)).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledOnce();

    vi.mocked(db.send).mockReset();
    await expect(consumeBoardingToken({ ...base, token: "short" })).resolves.toBeNull();
    expect(db.send).not.toHaveBeenCalled();
  });

  it("consumes a loopback token by its stored registration when the callback host has no verified domain", async () => {
    const token = "c".repeat(43);
    const registeredCallbackUrl = "http://127.0.0.1:4199/callback?from=dev";
    const record = boardingTokenRecord({
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
    });
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce({ Item: verifiedRegistration("ssr-rp.example", registeredCallbackUrl) })
      .mockResolvedValueOnce({});

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      ...target,
      callback: "http://127.0.0.1:4199/callback?from=dev&returnTo=%2Fhome",
    })).resolves.toEqual({
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
    });

    expect(vi.mocked(db.send).mock.calls[0][0]).toBeInstanceOf(GetCommand);
    expect(vi.mocked(db.send).mock.calls[1][0]).toBeInstanceOf(GetCommand);
    expect(vi.mocked(db.send).mock.calls[2][0]).toBeInstanceOf(TransactWriteCommand);
  });

  it("rejects a stored token when the callback does not match its registered URL", async () => {
    const record = boardingTokenRecord({
      registeredCallbackUrl: "http://127.0.0.1:4199/callback",
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
    });
    vi.mocked(db.send).mockResolvedValueOnce({ Item: record });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token: "c".repeat(43),
      targetDid: "did:plc:alice",
      ...target,
      callback: "http://127.0.0.1:4199/other",
    })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledOnce();
  });

  it.each([
    ["removed", null],
    ["changed", verifiedRegistration("ssr-rp.example", "http://127.0.0.1:4199/new-callback")],
  ])("rejects a stored token when its registration was %s", async (_label, registration) => {
    const registeredCallbackUrl = "http://127.0.0.1:4199/callback";
    const record = boardingTokenRecord({
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
    });
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce(registration ? { Item: registration } : { Item: undefined });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token: "c".repeat(43),
      targetDid: "did:plc:alice",
      ...target,
      callback: registeredCallbackUrl,
    })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledTimes(2);
    expect(vi.mocked(db.send).mock.calls.every(([command]) => !(command instanceof TransactWriteCommand))).toBe(true);
    expect((vi.mocked(db.send).mock.calls[1][0] as GetCommand).input).toMatchObject({
      TableName: "test-verified-domains",
      Key: { domain: "ssr-rp.example" },
      ConsistentRead: true,
    });
  });

  it("does not accept a surviving overlapping HTTPS registration for a withdrawn issuer", async () => {
    const sharedCallback = "https://app.example.com/callback";
    const record = boardingTokenRecord({
      registeredCallbackUrl: sharedCallback,
      appOrigin: "https://app.example.com",
      registeredDomain: "issuer.example",
    });
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce({ Item: undefined });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token: "e".repeat(43),
      targetDid: "did:plc:alice",
      ...target,
      callback: sharedCallback,
    })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledTimes(2);
    expect((vi.mocked(db.send).mock.calls[1][0] as GetCommand).input).toMatchObject({
      Key: { domain: "issuer.example" },
      ConsistentRead: true,
    });
    expect(vi.mocked(db.send).mock.calls.some(([command]) => command instanceof TransactWriteCommand)).toBe(false);
  });

  it("rejects non-HTTPS non-loopback registered callbacks", async () => {
    await expect(createBoardingToken(
      "session-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "http://app.example/callback",
      "app.example",
    )).rejects.toThrow("Invalid registered callback URL");
    expect(isRegisteredCallbackUrl(
      "http://app.example/callback",
      "http://app.example/callback",
    )).toBe(false);
  });
});
