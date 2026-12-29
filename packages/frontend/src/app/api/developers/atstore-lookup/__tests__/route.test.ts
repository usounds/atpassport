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
});
