import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { createBoardingIntent } from "@/lib/boarding";
import { resetRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/session", () => ({ getSessionUuid: vi.fn() }));
vi.mock("@/lib/models", () => ({ getAssociations: vi.fn() }));
vi.mock("@/lib/security", () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock("@/lib/boarding", () => ({ createBoardingIntent: vi.fn() }));

describe("POST /api/boarding/start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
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

  it("stores a session-bound boarding intent and appends ?atpstart=1 to redirectUrl", async () => {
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
    vi.mocked(createBoardingIntent).mockResolvedValueOnce({ expiresAt: 123456 });

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    await expect(res.json()).resolves.toEqual({
      redirectUrl: "https://app.example/callback?from=dir&atpstart=1",
    });
    expect(createBoardingIntent).toHaveBeenCalledWith({
      sessionUuid: "sess-1",
      targetKey: "app.example",
      did: "did:plc:alice",
      handle: "alice.bsky.social",
      pdsUrl: "https://bsky.social",
    });
  });

  it("does not duplicate atpstart when boardingUrl already contains it", async () => {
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
      boardingUrl: "https://app.example/callback?atpstart=1&from=dir",
    });
    vi.mocked(createBoardingIntent).mockResolvedValueOnce({ expiresAt: 123456 });

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      redirectUrl: "https://app.example/callback?atpstart=1&from=dir",
    });
  });

  it("rejects subdomain boardingUrl for file-verified domains", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([
      { uuid: "sess-1", did: "did:plc:alice", handle: "alice.bsky.social", pdsUrl: "https://bsky.social", createdAt: "now" },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "app.example",
      verifiedByDid: "did:plc:owner",
      status: "approved",
      verifiedAt: "now",
      method: "file",
      boardingUrl: "https://sub.app.example/auth/atpassport",
    });

    const res = await POST(makeReq({ domain: "app.example", did: "did:plc:alice" }));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "invalid_boarding_url" });
  });
});
