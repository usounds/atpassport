import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { resetRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/session", () => ({ getSessionUuid: vi.fn() }));
vi.mock("@/lib/models", () => ({ getAssociations: vi.fn() }));
vi.mock("@/lib/security", () => ({ getVerifiedDomainFromDb: vi.fn() }));

describe("POST /api/boarding/start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function makeReq(body: unknown, origin = "https://atpassport.net") {
    return new Request("https://atpassport.net/api/boarding/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Host: "atpassport.net",
      },
      body: JSON.stringify(body),
    });
  }

  it("rejects mismatched Origin with 403", async () => {
    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }, "https://evil.example"));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: "invalid_origin" });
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
    await expect(res.json()).resolves.toEqual({
      redirectUrl: "https://app.example/callback?from=dir&iss=https%3A%2F%2Fatpassport.net&login_hint=alice.bsky.social",
    });

  });

  it.each(["file", "dns"] as const)("rejects subdomain boardingUrl for %s-verified domains", async (method) => {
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

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "invalid_boarding_url" });
  });
});
