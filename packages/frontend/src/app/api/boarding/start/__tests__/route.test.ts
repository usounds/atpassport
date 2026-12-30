import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { resetRateLimit } from "@/lib/rate-limit";
import { confirmAppAccess, createBoardingToken, isAppAccessConfirmed } from "@/lib/app-access";

vi.mock("@/lib/session", () => ({ getSessionUuid: vi.fn() }));
vi.mock("@/lib/models", () => ({ getAssociations: vi.fn() }));
vi.mock("@/lib/security", () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock("@/lib/app-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/app-access")>();
  return {
    ...actual,
    confirmAppAccess: vi.fn(),
    createBoardingToken: vi.fn(),
    isAppAccessConfirmed: vi.fn(),
  };
});

describe("POST /api/boarding/start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    vi.mocked(createBoardingToken).mockResolvedValue("a".repeat(43));
    vi.mocked(confirmAppAccess).mockImplementation(async (_uuid, appOrigin) => ({
      appOrigin,
      confirmedAt: "2026-01-01T00:00:00.000Z",
    }));
    resetRateLimit();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function makeReq(body: Record<string, unknown>, origin = "https://atpassport.net") {
    return new Request("https://atpassport.net/api/boarding/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Host: "atpassport.net",
      },
      body: JSON.stringify({ appOrigin: "https://app.example", ...body }),
    });
  }

  it("rejects mismatched Origin with 403", async () => {
    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }, "https://evil.example"));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: "invalid_origin" });
  });

  it("rejects a missing or mismatched appOrigin without confirming or issuing a token", async () => {
    vi.mocked(getSessionUuid).mockResolvedValue("sess-1");
    vi.mocked(getAssociations).mockResolvedValue([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "https://app.example/callback",
    });

    const missing = await POST(makeReq({
      domain: "app.example",
      did: "did:plc:alice",
      appOrigin: undefined,
    }));
    expect(missing.status).toBe(400);

    const mismatch = await POST(makeReq({
      domain: "app.example",
      did: "did:plc:alice",
      appOrigin: "https://old.example",
    }));
    expect(mismatch.status).toBe(409);
    await expect(mismatch.json()).resolves.toEqual({ error: "app_origin_mismatch" });
    expect(confirmAppAccess).not.toHaveBeenCalled();
    expect(createBoardingToken).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce(null);
    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(401);
  });

  it("raises the boarding start rate limit for E2E runs", async () => {
    vi.stubEnv("E2E_TEST", "true");
    vi.mocked(getSessionUuid).mockResolvedValue(null);

    for (let attempt = 0; attempt < 21; attempt += 1) {
      const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
      expect(res.status).toBe(401);
    }
  });

  it("rejects DIDs not owned by the current session with 403", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([]);
    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:other" }));
    expect(res.status).toBe(403);
  });

  it("rejects unverified or unconfigured domains", async () => {
    vi.mocked(getSessionUuid).mockResolvedValue("sess-1");
    vi.mocked(getAssociations).mockResolvedValue([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce(null);
    expect((await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }))).status).toBe(404);

    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
    });
    expect((await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }))).status).toBe(400);
  });

  it("requires explicit first-use confirmation before issuing a boarding token", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "https://app.example/callback",
    });
    vi.mocked(isAppAccessConfirmed).mockResolvedValueOnce(false);

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: "confirmation_required",
      appOrigin: "https://app.example",
    });
    expect(confirmAppAccess).not.toHaveBeenCalled();
    expect(createBoardingToken).not.toHaveBeenCalled();
  });

  it("stores confirmation only when confirm=true and then issues a token", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "https://app.example/callback",
    });
    vi.mocked(isAppAccessConfirmed).mockResolvedValueOnce(false);

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice", confirm: true }));
    expect(res.status).toBe(200);
    expect(confirmAppAccess).toHaveBeenCalledWith("sess-1", "https://app.example");
    expect(createBoardingToken).toHaveBeenCalledWith(
      "sess-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "https://app.example/callback",
      "app.example",
    );
  });

  it("does not redirect if the registration changes before token issuance", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "https://app.example/callback",
    });
    vi.mocked(createBoardingToken).mockResolvedValueOnce(null);

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: "boarding_registration_changed" });
    expect(res.headers.get("Cache-Control")).toBeNull();
  });

  it("appends issuer and login hint to redirectUrl", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "oauth",
      boardingUrl: "https://app.example/callback?from=dir",
    });

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const data = await res.json() as { redirectUrl: string };
    const redirectUrl = new URL(data.redirectUrl);
    expect(redirectUrl.origin).toBe("https://app.example");
    expect(redirectUrl.pathname).toBe("/callback");
    expect(redirectUrl.searchParams.get("from")).toBe("dir");
    expect(redirectUrl.searchParams.get("iss")).toBe("https://atpassport.net");
    expect(redirectUrl.searchParams.get("login_hint")).toBe("alice.bsky.social");
    expect(redirectUrl.searchParams.get("boarding_token")).toBe("a".repeat(43));
    expect(getAssociations).toHaveBeenCalledWith("sess-1", true);
    expect(getVerifiedDomainFromDb).toHaveBeenCalledWith("app.example", true);
    expect(createBoardingToken).toHaveBeenCalledWith(
      "sess-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "https://app.example/callback?from=dir",
      "app.example",
    );
  });

  it.each(["file", "dns"] as const)("accepts subdomain boardingUrl for %s-verified domains", async (method) => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method,
      boardingUrl: "https://sub.app.example/auth/atpassport",
    });

    const res = await POST(makeReq({
      domain: "app.example",
      did: "did:plc:alice",
      appOrigin: "https://sub.app.example",
    }));
    expect(res.status).toBe(200);
    const data = await res.json() as { redirectUrl: string };
    const redirectUrl = new URL(data.redirectUrl);
    expect(redirectUrl.origin).toBe("https://sub.app.example");
    expect(redirectUrl.pathname).toBe("/auth/atpassport");
    expect(redirectUrl.searchParams.get("boarding_token")).toBe("a".repeat(43));
    expect(createBoardingToken).toHaveBeenCalledWith(
      "sess-1",
      "did:plc:alice",
      "alice.bsky.social",
      "https://bsky.social",
      "https://sub.app.example/auth/atpassport",
      "app.example",
    );
  });

  it.each(["file", "dns"] as const)("rejects suffix-confused boardingUrl for %s-verified domains", async (method) => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method,
      boardingUrl: "https://evilapp.example/auth/atpassport",
    });

    const res = await POST(makeReq({
      domain: "app.example",
      did: "did:plc:alice",
      appOrigin: "https://evilapp.example",
    }));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "invalid_boarding_url" });
    expect(createBoardingToken).not.toHaveBeenCalled();
  });
});
