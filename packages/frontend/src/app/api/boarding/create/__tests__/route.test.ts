import { describe, expect, it, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { createBoardingTicket } from "@/lib/boarding";
import { resetRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/session", () => ({ getSessionUuid: vi.fn() }));
vi.mock("@/lib/models", () => ({ getAssociations: vi.fn() }));
vi.mock("@/lib/security", () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock("@/lib/boarding", () => ({ createBoardingTicket: vi.fn() }));

describe("POST /api/boarding/create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
  });

  it("rejects cross-origin requests", async () => {
    const req = new Request("https://atpassport.net/api/boarding/create", {
      method: "POST",
      headers: { host: "atpassport.net", origin: "https://evil.example" },
      body: JSON.stringify({ domain: "skyblur.uk", did: "did:plc:alice" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("returns 401 when unauthenticated", async () => {
    vi.mocked(getSessionUuid).mockResolvedValue(null);
    const req = new Request("https://atpassport.net/api/boarding/create", {
      method: "POST",
      headers: { host: "atpassport.net", origin: "https://atpassport.net" },
      body: JSON.stringify({ domain: "skyblur.uk", did: "did:plc:alice" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 when DID is not owned by the session", async () => {
    vi.mocked(getSessionUuid).mockResolvedValue("sess-1");
    vi.mocked(getAssociations).mockResolvedValue([]);
    const req = new Request("https://atpassport.net/api/boarding/create", {
      method: "POST",
      headers: { host: "atpassport.net", origin: "https://atpassport.net" },
      body: JSON.stringify({ domain: "skyblur.uk", did: "did:plc:alice" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("creates a boarding ticket for a verified domain with boardingUrl", async () => {
    vi.mocked(getSessionUuid).mockResolvedValue("sess-1");
    vi.mocked(getAssociations).mockResolvedValue([
      {
        uuid: "sess-1",
        did: "did:plc:alice",
        handle: "alice.bsky.social",
        pdsUrl: "https://bsky.social",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: "skyblur.uk",
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
      boardingUrl: "https://skyblur.uk/callback",
      boardingMode: "postmessage",
    });
    vi.mocked(createBoardingTicket).mockResolvedValue({
      ticket: "a".repeat(43),
      expiresAt: 1700000060,
    });

    const req = new Request("https://atpassport.net/api/boarding/create", {
      method: "POST",
      headers: { host: "atpassport.net", origin: "https://atpassport.net" },
      body: JSON.stringify({ domain: "skyblur.uk", did: "did:plc:alice" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    await expect(res.json()).resolves.toEqual({
      ticket: "a".repeat(43),
      boardingUrl: "https://skyblur.uk/callback",
      targetOrigin: "https://skyblur.uk",
      mode: "postmessage",
      expiresAt: 1700000060,
    });
  });
});
