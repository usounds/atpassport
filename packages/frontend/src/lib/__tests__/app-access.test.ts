import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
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

  it("creates a five-minute token bound to session, DID, and registered callback", async () => {
    vi.mocked(db.send).mockResolvedValue({});
    const token = await createBoardingToken(
      "session-1",
      "did:plc:alice",
      "https://app.example/callback?from=directory",
      "app.example",
    );

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const command = vi.mocked(db.send).mock.calls[0][0] as PutCommand;
    expect(command.input.Item).toMatchObject({
      uuid: "session-1",
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl: "https://app.example/callback?from=directory",
      appOrigin: "https://app.example",
      registeredDomain: "app.example",
    });
    const item = command.input.Item as { did: string; expiresAt: number };
    expect(item.did).toMatch(/^__boarding_token__:[a-f0-9]{64}$/);
    expect(item.expiresAt - Math.floor(Date.now() / 1000)).toBe(BOARDING_TOKEN_TTL_SECONDS);
  });

  it("atomically consumes a valid token once and preserves custom query params", async () => {
    const token = "a".repeat(43);
    const registeredCallbackUrl = "https://app.example/callback?from=directory";
    const old = {
      uuid: "session-1",
      did: "__boarding_token__:hash",
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "https://app.example",
      expiresAt: Math.floor(Date.now() / 1000) + 100,
    };
    vi.mocked(db.send).mockResolvedValueOnce({ Attributes: old });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      callback: "https://app.example/callback?from=directory&returnTo=%2Fhome",
      registeredCallbackUrl,
    })).resolves.toEqual({
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "https://app.example",
    });

    const command = vi.mocked(db.send).mock.calls[0][0] as DeleteCommand;
    expect(command).toBeInstanceOf(DeleteCommand);
    expect(command.input.ReturnValues).toBe("ALL_OLD");
    expect(command.input.ConditionExpression).toContain("targetDid = :targetDid");
    expect(command.input.ConditionExpression).toContain("registeredCallbackUrl = :registeredCallbackUrl");
    expect(command.input.ConditionExpression).toContain("expiresAt > :now");

    vi.mocked(db.send).mockRejectedValueOnce(Object.assign(new Error("used"), {
      name: "ConditionalCheckFailedException",
    }));
    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      callback: "https://app.example/callback?from=directory",
      registeredCallbackUrl,
    })).resolves.toBeNull();
  });

  it("rejects modified callbacks, wrong DIDs, expired tokens, and malformed tokens", async () => {
    const registeredCallbackUrl = "https://app.example/callback";
    const base = {
      uuid: "session-1",
      token: "b".repeat(43),
      targetDid: "did:plc:alice",
      callback: "https://app.example/callback",
      registeredCallbackUrl,
    };

    await expect(consumeBoardingToken({
      ...base,
      callback: "https://app.example/modified",
    })).resolves.toBeNull();
    expect(db.send).not.toHaveBeenCalled();

    vi.mocked(db.send).mockRejectedValue(Object.assign(new Error("mismatch"), {
      name: "ConditionalCheckFailedException",
    }));
    await expect(consumeBoardingToken({ ...base, targetDid: "did:plc:other" })).resolves.toBeNull();
    await expect(consumeBoardingToken({ ...base, token: "short" })).resolves.toBeNull();

    vi.mocked(db.send).mockResolvedValue({ Attributes: {
      uuid: "session-1",
      did: "__boarding_token__:hash",
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "https://app.example",
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    } });
    await expect(consumeBoardingToken(base)).resolves.toBeNull();
  });

  it("consumes by stored callback registration when the callback host has no verified domain", async () => {
    const token = "c".repeat(43);
    const registeredCallbackUrl = "http://127.0.0.1:4199/callback?from=dev";
    const record = {
      uuid: "session-1",
      did: `__boarding_token__:${"0".repeat(64)}`,
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
      expiresAt: Math.floor(Date.now() / 1000) + 100,
    };
    const verifiedRegistration = {
      domain: "ssr-rp.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: registeredCallbackUrl,
    };
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce({ Item: verifiedRegistration })
      .mockResolvedValueOnce({ Attributes: record });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token,
      targetDid: "did:plc:alice",
      callback: "http://127.0.0.1:4199/callback?from=dev&returnTo=%2Fhome",
    })).resolves.toEqual({
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
    });

    expect(vi.mocked(db.send).mock.calls[0][0]).toBeInstanceOf(GetCommand);
    expect(vi.mocked(db.send).mock.calls[1][0]).toBeInstanceOf(GetCommand);
    const del = vi.mocked(db.send).mock.calls[2][0] as DeleteCommand;
    expect(del).toBeInstanceOf(DeleteCommand);
    expect(del.input.ConditionExpression).toContain("registeredCallbackUrl = :registeredCallbackUrl");
  });

  it("rejects a stored token when the callback does not match its registered URL", async () => {
    const record = {
      uuid: "session-1",
      did: `__boarding_token__:${"0".repeat(64)}`,
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl: "http://127.0.0.1:4199/callback",
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
      expiresAt: Math.floor(Date.now() / 1000) + 100,
    };
    vi.mocked(db.send).mockResolvedValueOnce({ Item: record });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token: "c".repeat(43),
      targetDid: "did:plc:alice",
      callback: "http://127.0.0.1:4199/other",
    })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledOnce();
  });

  it.each([
    ["removed", null],
    ["changed", {
      domain: "ssr-rp.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "http://127.0.0.1:4199/new-callback",
    }],
  ])("rejects a stored token when its registration was %s", async (_label, registration) => {
    const registeredCallbackUrl = "http://127.0.0.1:4199/callback";
    const record = {
      uuid: "session-1",
      did: `__boarding_token__:${"0".repeat(64)}`,
      recordType: "boarding_token",
      targetDid: "did:plc:alice",
      registeredCallbackUrl,
      appOrigin: "http://127.0.0.1:4199",
      registeredDomain: "ssr-rp.example",
      expiresAt: Math.floor(Date.now() / 1000) + 100,
    };
    vi.mocked(db.send)
      .mockResolvedValueOnce({ Item: record })
      .mockResolvedValueOnce(registration ? { Item: registration } : { Item: undefined });

    await expect(consumeBoardingToken({
      uuid: "session-1",
      token: "c".repeat(43),
      targetDid: "did:plc:alice",
      callback: registeredCallbackUrl,
    })).resolves.toBeNull();
    expect(db.send).toHaveBeenCalledTimes(2);
    expect(vi.mocked(db.send).mock.calls.every(([command]) => !(command instanceof DeleteCommand))).toBe(true);
  });

  it("rejects non-HTTPS non-loopback registered callbacks", async () => {
    await expect(createBoardingToken(
      "session-1",
      "did:plc:alice",
      "http://app.example/callback",
      "app.example",
    )).rejects.toThrow("Invalid registered callback URL");
    expect(isRegisteredCallbackUrl(
      "http://app.example/callback",
      "http://app.example/callback",
    )).toBe(false);
  });
});
