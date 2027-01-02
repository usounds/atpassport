import { describe, expect, it, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { lookupAppInfoBySources } from "@/lib/atstore";
import { resetRateLimit } from "@/lib/rate-limit";
import { fetchAndValidateOAuthClientMetadata } from "@/lib/oauth-client-metadata-fetch";

vi.mock("@/lib/security", () => ({ getVerifiedDomainFromDb: vi.fn() }));
vi.mock("@/lib/atstore", () => ({ lookupAppInfoBySources: vi.fn() }));
vi.mock('@/lib/atstore-category-cache', () => ({ cacheAtStoreCategories: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/oauth-client-metadata-fetch", () => ({ fetchAndValidateOAuthClientMetadata: vi.fn() }));

describe("POST /api/developers/atstore-lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
  });

  it("returns 404 when domain is not verified", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce(null);
    const req = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "unverified.example" }),
    });
    expect((await POST(req)).status).toBe(404);
  });

  it("returns at-store lookup result for verified domain", async () => {
    const metadata = {
      oauthClientId: "https://chronosky.app/oauth-client-metadata.json",
      appName: "Chronosky",
      appUrl: "https://chronosky.app/",
      privacyPolicyUrl: null,
      termsOfServiceUrl: null,
      metadataSyncedAt: "2026-01-01T00:00:00Z",
    };
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({ ok: true, metadata });
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "chronosky.app",
      appInfoSources: ["atstore"],
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
    });
    vi.mocked(lookupAppInfoBySources).mockResolvedValueOnce({
      found: true,
      data: {
        uri: "at://did:plc:dev/fyi.atstore.listing.detail/chronosky",
        name: "Chronosky",
        description: "Schedule posts",
        fullDescription: null,
        iconUrl: null,
        localized: null,
        publishedByDeveloper: null,
        categorySlugs: ["apps/bluesky/scheduling"],
        appTags: ["scheduling"],
        oauthClientId: "https://chronosky.app/oauth-client-metadata.json",
        externalUrl: "https://chronosky.app/",
      },
    });

    const req = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "chronosky.app" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(
      expect.objectContaining({
        success: true,
        found: true,
        oauthMetadata: metadata,
      }),
    );
  });

  it("returns 400 for malformed JSON or invalid domain format", async () => {
    const badJson = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: "{not-json",
    });
    const badJsonRes = await POST(badJson);
    expect(badJsonRes.status).toBe(400);
    await expect(badJsonRes.json()).resolves.toEqual({ success: false, error: "invalid_request" });

    const badDomain = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "not a domain!" }),
    });
    const badDomainRes = await POST(badDomain);
    expect(badDomainRes.status).toBe(400);
    await expect(badDomainRes.json()).resolves.toEqual({ success: false, error: "invalid_request" });
  });

  it("returns 404 when verified domain has no external appInfoSources", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "manual.example",
      appInfoSources: ["manual"],
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
    });
    const req = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "manual.example" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ success: false, error: "not_found" });
  });

  it("returns oauthMetadataError when OAuth metadata fetch fails", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "meta-fail.example",
      appInfoSources: ["atstore"],
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "file",
    });
    vi.mocked(lookupAppInfoBySources).mockResolvedValueOnce({
      found: true,
      data: {
        uri: null,
        name: "MetaFail",
        description: "Desc",
        fullDescription: null,
        iconUrl: null,
        localized: null,
        publishedByDeveloper: null,
        categorySlugs: [],
        appTags: [],
        oauthClientId: "https://meta-fail.example/client.json",
        externalUrl: "https://meta-fail.example/",
      },
    });
    vi.mocked(fetchAndValidateOAuthClientMetadata).mockResolvedValueOnce({
      ok: false,
      error: "oauth_metadata_fetch_failed",
      message: "fetch failed",
    });

    const req = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "meta-fail.example" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(
      expect.objectContaining({
        success: true,
        found: true,
        oauthMetadata: null,
        oauthMetadataError: "oauth_metadata_fetch_failed",
      }),
    );
  });

  it("enforces IP and domain rate limits with 429", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: "limited.example",
      appInfoSources: ["atstore"],
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
    });
    vi.mocked(lookupAppInfoBySources).mockResolvedValue({ found: false, data: null });

    // 5 domain calls from distinct IPs pass, 6th returns 429
    for (let i = 1; i <= 5; i += 1) {
      const res = await POST(
        new Request("https://atpassport.net/api/developers/atstore-lookup", {
          method: "POST",
          headers: { "x-forwarded-for": `203.0.113.${i}` },
          body: JSON.stringify({ domain: "limited.example" }),
        }),
      );
      expect(res.status).toBe(200);
    }
    const domainLimited = await POST(
      new Request("https://atpassport.net/api/developers/atstore-lookup", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.99" },
        body: JSON.stringify({ domain: "limited.example" }),
      }),
    );
    expect(domainLimited.status).toBe(429);

    // 10 calls from same IP across distinct domains pass, 11th returns 429
    resetRateLimit();
    for (let i = 1; i <= 10; i += 1) {
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce(null);
      const res = await POST(
        new Request("https://atpassport.net/api/developers/atstore-lookup", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.10" },
          body: JSON.stringify({ domain: `d${i}.example` }),
        }),
      );
      expect(res.status).toBe(404);
    }
    const ipLimited = await POST(
      new Request("https://atpassport.net/api/developers/atstore-lookup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.10" },
        body: JSON.stringify({ domain: "d11.example" }),
      }),
    );
    expect(ipLimited.status).toBe(429);
  });

  it("returns 500 when lookup throws unexpectedly", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValueOnce({
      domain: "boom.example",
      appInfoSources: ["atstore"],
      verifiedByDid: "did:plc:dev",
      status: "approved",
      verifiedAt: "2026-01-01T00:00:00Z",
      method: "oauth",
    });
    vi.mocked(lookupAppInfoBySources).mockRejectedValueOnce(new Error("boom"));

    const req = new Request("https://atpassport.net/api/developers/atstore-lookup", {
      method: "POST",
      body: JSON.stringify({ domain: "boom.example" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ success: false, error: "internal_error" });
    errSpy.mockRestore();
  });
});
