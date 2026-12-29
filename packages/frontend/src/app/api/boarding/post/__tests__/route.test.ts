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

function makeFormRequest(fields: Record<string, string>, headers: Record<string, string> = {}) {
  const form = new URLSearchParams(fields);
  return new Request("https://atpassport.net/api/boarding/post", {
    method: "POST",
    headers: {
      host: "atpassport.net",
      origin: "https://atpassport.net",
      "sec-fetch-site": "same-origin",
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: form.toString(),
  });
}

describe("POST /api/boarding/post", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
  });

  it("rejects missing or cross-origin Origin and cross-site Sec-Fetch-Site", async () => {
    const noOrigin = new Request("https://atpassport.net/api/boarding/post", {
      method: "POST",
      headers: {
        host: "atpassport.net",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "domain=skyblur.uk&did=did%3Aplc%3Aalice",
    });
    expect((await POST(noOrigin)).status).toBe(403);

    const badOrigin = makeFormRequest(
      { domain: "skyblur.uk", did: "did:plc:alice" },
      { origin: "https://evil.example" },
    );
    expect((await POST(badOrigin)).status).toBe(403);

    const crossSite = makeFormRequest(
      { domain: "skyblur.uk", did: "did:plc:alice" },
      { "sec-fetch-site": "cross-site" },
    );
    expect((await POST(crossSite)).status).toBe(403);
  });

  it("returns 401 when unauthenticated and 403 when DID is not owned", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce(null);
    expect((await POST(makeFormRequest({ domain: "skyblur.uk", did: "did:plc:alice" }))).status).toBe(401);

    vi.mocked(getSessionUuid).mockResolvedValueOnce("sess-1");
    vi.mocked(getAssociations).mockResolvedValueOnce([]);
    expect((await POST(makeFormRequest({ domain: "skyblur.uk", did: "did:plc:alice" }))).status).toBe(403);
  });

  it("rejects domains not configured for POST boarding", async () => {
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
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "skyblur.uk",
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
      boardingUrl: "https://skyblur.uk/callback",
      boardingMode: "postmessage",
    });

    expect((await POST(makeFormRequest({ domain: "skyblur.uk", did: "did:plc:alice" }))).status).toBe(400);
  });

  it("returns non-cacheable HTML with hidden form and per-response single-origin form-action CSP", async () => {
    const ticket = "t".repeat(43);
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
      boardingUrl: "https://skyblur.uk/api/atpassport/callback?from=dir",
      boardingMode: "post",
    });
    vi.mocked(createBoardingTicket).mockResolvedValue({
      ticket,
      expiresAt: 1700000060,
    });

    const res = await POST(makeFormRequest({ domain: "skyblur.uk", did: "did:plc:alice" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(res.headers.get("Pragma")).toBe("no-cache");
    expect(res.headers.get("Vary")).toBe("Cookie");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const csp = res.headers.get("Content-Security-Policy") || "";
    expect(csp).toContain("form-action https://skyblur.uk;");
    expect(csp).not.toContain("form-action 'self' https:");
    expect(csp).toContain("frame-ancestors 'none'");

    const nonceMatch = /script-src 'nonce-([^']+)'/.exec(csp);
    expect(nonceMatch).not.toBeNull();
    const html = await res.text();
    expect(html).toContain(`<script nonce="${nonceMatch![1]}">`);
    expect(html).toContain('<form id="boarding-form" method="POST" action="https://skyblur.uk/api/atpassport/callback?from=dir">');
    expect(html).toContain(`<input type="hidden" name="atpticket" value="${ticket}" />`);
  });
});
