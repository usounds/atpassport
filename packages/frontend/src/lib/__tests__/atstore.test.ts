import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  lookupAppInfoBySources,
  lookupAtStoreByDomain,
  lookupExternalDeveloperVerifications,
} from "../atstore";
import { fetchPinnedJson } from "../verification-fetch";
import {
  checkTokimekiVerification,
  lookupTokimekiAtmosphereByDomain,
} from "../tokimeki-atmosphere";

vi.mock("../verification-fetch", () => ({
  fetchPinnedJson: vi.fn(),
}));
vi.mock("../tokimeki-atmosphere", () => ({
  checkTokimekiVerification: vi.fn(),
  lookupTokimekiAtmosphereByDomain: vi.fn(),
}));

describe("atstore lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lookupTokimekiAtmosphereByDomain).mockResolvedValue({ found: false, data: null });
    vi.mocked(checkTokimekiVerification).mockResolvedValue({ checked: true, verified: false });
  });

  it("loads listing via getListing and OAuth clientMetadataUrl via getListingAuth", async () => {
    const iconUrl = "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:abc123/icon@png";
    const heroImageUrl = "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:abc123/cover@jpeg";
    const screenshot = "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:abc123/screenshot@jpeg";
    const fullDescription = `Line 1  keeps spaces\n\n${"A".repeat(180)}`;
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          isStoreManaged: false,
          listing: {
            uri: "at://did:plc:abc123/fyi.atstore.listing.detail/chronosky",
            name: "Chronosky\u202E",
            tagline: "Schedule Bluesky posts\u200E easily.",
            iconUrl,
            heroImageUrl,
            externalUrl: "https://chronosky.app",
            categorySlug: "tools/scheduling",
            appTags: [" Photo ", "photo", "video"],
          },
          sourceFullDescription: fullDescription,
          screenshots: [screenshot, "https://evil.example/screenshot.png", screenshot],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          clientMetadataUrl: "https://chronosky.app/oauth-client-metadata.json",
        },
      });

    const result = await lookupAtStoreByDomain("chronosky.app", "oauth");
    expect(result).toEqual({
      found: true,
      data: {
        uri: "at://did:plc:abc123/fyi.atstore.listing.detail/chronosky",
        name: "Chronosky",
        description: "Schedule Bluesky posts easily.",
        fullDescription,
        iconUrl,
        heroImageUrl,
        screenshotUrls: [screenshot],
        localized: null,
        publishedByDeveloper: true,
        categorySlugs: ["tools/scheduling"],
        appTags: ["photo", "video"],
        oauthClientId: "https://chronosky.app/oauth-client-metadata.json",
        externalUrl: "https://chronosky.app/",
      },
    });
    expect(lookupTokimekiAtmosphereByDomain).not.toHaveBeenCalled();
  });

  it("falls back to searchListings, rejects mismatched externalUrl host, and drops non-cdn.bsky.app iconUrl", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({ ok: false, error: "unreachable_url", message: "404" })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          listings: [
            {
              uri: "at://did:plc:evil/fyi.atstore.listing.detail/x",
              name: "Wrong App",
              externalUrl: "https://not-example.com",
            },
            {
              uri: "at://did:plc:good/fyi.atstore.listing.detail/y",
              name: "Example App",
              description: "A helpful app for Bluesky.",
              iconUrl: "https://evil.example/icon.png",
            heroImageUrl: "https://evil.example/cover.png",
              externalUrl: "https://example.com/app",
              appTags: ["social"],
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          isStoreManaged: true,
          listing: {
            uri: "at://did:plc:good/fyi.atstore.listing.detail/y",
            name: "Example App",
            description: "A helpful app for Bluesky.",
            iconUrl: "https://evil.example/icon.png",
            heroImageUrl: "https://evil.example/cover.png",
            externalUrl: "https://example.com/app",
          },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          // Cross-domain clientMetadataUrl must be dropped
          clientMetadataUrl: "https://evil.example/oauth.json",
        },
      });

    const result = await lookupAtStoreByDomain("example.com", "oauth");
    expect(result.found).toBe(true);
    expect(result.data).toEqual({
      uri: "at://did:plc:good/fyi.atstore.listing.detail/y",
      name: "Example App",
      description: "A helpful app for Bluesky.",
      fullDescription: "A helpful app for Bluesky.",
      iconUrl: null,
      heroImageUrl: null,
      screenshotUrls: [],
      localized: null,
      publishedByDeveloper: false,
      categorySlugs: [],
      appTags: ["social"],
      oauthClientId: null,
      externalUrl: "https://example.com/app",
    });
  });

  it("merges primary categorySlug with categorySlugs first and normalizes appTags", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        listing: {
          uri: "at://did:plc:abc123/fyi.atstore.listing.detail/merge",
          name: "Merge App",
          externalUrl: "https://example.com/",
          categorySlug: "apps/bluesky",
          categorySlugs: ["apps/bluesky/moderation", "apps/bluesky", "Invalid Slug"],
          appTags: ["  PHOTO ", "", "Photo", "video"],
        },
      },
    });

    const result = await lookupAtStoreByDomain("example.com", "oauth", false);
    expect(result.data).toMatchObject({
      categorySlugs: ["apps/bluesky", "apps/bluesky/moderation"],
      appTags: ["photo", "video"],
    });
  });

  it.each(["file", "dns"] as const)("allows subdomain clientMetadataUrl for %s-verified domains", async (method) => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          listing: {
            uri: "at://did:plc:abc123/fyi.atstore.listing.detail/sub",
            name: "Example App",
            externalUrl: "https://example.com/",
          },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          clientMetadataUrl: "https://api.example.com/oauth-client-metadata.json",
        },
      });

    const result = await lookupAtStoreByDomain("example.com", method);
    expect(result.found).toBe(true);
    expect(result.data?.oauthClientId).toBe("https://api.example.com/oauth-client-metadata.json");
  });

  it.each(["file", "dns"] as const)("drops suffix-confused clientMetadataUrl for %s-verified domains", async (method) => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          listing: {
            uri: "at://did:plc:abc123/fyi.atstore.listing.detail/suffix",
            name: "Example App",
            externalUrl: "https://example.com/",
          },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          clientMetadataUrl: "https://evilexample.com/oauth-client-metadata.json",
        },
      });

    const result = await lookupAtStoreByDomain("example.com", method);
    expect(result.found).toBe(true);
    expect(result.data?.oauthClientId).toBeNull();
  });

  it("queries only TOKIMEKI Apps when lookupAppInfoBySources(['tokimeki']) is called", async () => {
    vi.mocked(lookupTokimekiAtmosphereByDomain).mockResolvedValueOnce({
      found: true,
      data: {
        uri: "at://did:plc:toki/tech.tokimeki.atmosphere.service/r1",
        name: "Toki App",
        description: "Short",
        fullDescription: "Long description",
        iconUrl: "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:toki/icon@jpeg",
        localized: { en: { name: "Toki App", description: "Short EN" } },
        categorySlugs: ["tools"],
        externalUrl: "https://toki.example/",
        verifiedByDeveloper: true,
      },
    });

    const result = await lookupAppInfoBySources(["tokimeki"], "toki.example", "oauth", false);
    expect(fetchPinnedJson).not.toHaveBeenCalled();
    expect(result.found).toBe(true);
    expect(result.data).toMatchObject({
      name: "Toki App",
      description: "Short",
      fullDescription: "Long description",
      publishedByDeveloper: null,
      categorySlugs: ["tools"],
      appTags: [],
      oauthClientId: null,
      externalUrl: "https://toki.example/",
    });
  });

  it("merges TOKIMEKI text/icon with at-store OAuth/categories when both sources are enabled", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          isStoreManaged: false,
          listing: {
            uri: "at://did:plc:abc123/fyi.atstore.listing.detail/skyblur",
            name: "Skyblur",
            tagline: "Post spoiler-protected content.",
            description: "Full English description from at-store.",
            iconUrl: "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:abc123/atstore@png",
            externalUrl: "https://skyblur.uk/",
            categorySlugs: ["apps/bluesky/moderation"],
            appTags: ["Photo"],
          },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          clientMetadataUrl: "https://skyblur.uk/oauth-client-metadata.json",
        },
      });
    vi.mocked(lookupTokimekiAtmosphereByDomain).mockResolvedValueOnce({
      found: true,
      data: {
        uri: "at://did:plc:abc123/tech.tokimeki.atmosphere.service/rkey1",
        name: "Skyblur",
        description: "伏せ字をポストできます。",
        fullDescription: "SkyblurはBlueskyの投稿を伏せ字にします。",
        iconUrl: "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:abc123/tokimeki@jpeg",
        localized: null,
        categorySlugs: ["social"],
        externalUrl: "https://skyblur.uk/ja",
        verifiedByDeveloper: true,
      },
    });

    const result = await lookupAppInfoBySources(["atstore", "tokimeki"], "skyblur.uk", "oauth");
    expect(result).toEqual({
      found: true,
      data: {
        uri: "at://did:plc:abc123/fyi.atstore.listing.detail/skyblur",
        name: "Skyblur",
        description: "伏せ字をポストできます。",
        fullDescription: "SkyblurはBlueskyの投稿を伏せ字にします。",
        iconUrl: "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:abc123/tokimeki@jpeg",
        heroImageUrl: null,
        screenshotUrls: [],
        localized: {
          en: {
            name: "Skyblur",
            description: "Post spoiler-protected content.",
            fullDescription: "Full English description from at-store.",
            source: "atstore",
          },
        },
        fieldSources: {
          name: "tokimeki",
          description: "tokimeki",
          fullDescription: "tokimeki",
          iconUrl: "tokimeki",
        },
        publishedByDeveloper: true,
        categorySlugs: ["apps/bluesky/moderation"],
        appTags: ["photo"],
        oauthClientId: "https://skyblur.uk/oauth-client-metadata.json",
        externalUrl: "https://skyblur.uk/",
      },
    });
  });

  it("uses TOKIMEKI category only as a fallback when at-store categories are empty", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        listing: {
          uri: "at://did:plc:abc123/fyi.atstore.listing.detail/skyblur",
          name: "Skyblur",
          externalUrl: "https://skyblur.uk/",
        },
      },
    });
    vi.mocked(lookupTokimekiAtmosphereByDomain).mockResolvedValueOnce({
      found: true,
      data: {
        uri: "at://did:plc:toki/tech.tokimeki.atmosphere.service/rkey1",
        name: "Skyblur",
        description: "Short",
        fullDescription: "Long description",
        iconUrl: null,
        localized: null,
        categorySlugs: ["social"],
        externalUrl: "https://skyblur.uk/",
        verifiedByDeveloper: true,
      },
    });

    const result = await lookupAppInfoBySources(["atstore", "tokimeki"], "skyblur.uk", "oauth", false);
    expect(result.found).toBe(true);
    expect(result.data?.categorySlugs).toEqual(["social"]);
    expect(result.data?.appTags).toEqual([]);
  });

  it("returns independent developer verification flags from both at-store and TOKIMEKI Apps", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        isStoreManaged: false,
        listing: {
          uri: "at://did:plc:abc123/fyi.atstore.listing.detail/skyblur",
          name: "Skyblur",
          externalUrl: "https://skyblur.uk/",
        },
      },
    });
    vi.mocked(checkTokimekiVerification).mockResolvedValueOnce({
      checked: true,
      verified: true,
    });

    const verifications = await lookupExternalDeveloperVerifications("skyblur.uk", "oauth");
    expect(verifications.atstore).toBe(true);
    expect(verifications.tokimeki).toBe(true);
    expect(verifications.atStoreResult.found).toBe(true);
  });

  it("resolves search results without externalUrl using the listing detail response", async () => {
    const uri = "at://did:plc:abc123/fyi.atstore.listing.detail/skyblur";
    const listing = { uri, name: "Skyblur", tagline: "Spoiler protection", categorySlug: "apps/bluesky/moderation" };
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({ ok: false, error: "unreachable_url", message: "404" })
      .mockResolvedValueOnce({ ok: true, data: { listings: [listing] } })
      .mockResolvedValueOnce({ ok: true, data: { listing, externalUrl: "https://skyblur.uk/" } })
      .mockResolvedValueOnce({ ok: true, data: { clientMetadataUrl: "https://skyblur.uk/oauth-client-metadata.json" } });

    expect(await lookupAtStoreByDomain("skyblur.uk")).toMatchObject({
      found: true,
      data: {
        name: "Skyblur",
        description: "Spoiler protection",
        externalUrl: "https://skyblur.uk/",
        oauthClientId: "https://skyblur.uk/oauth-client-metadata.json",
      },
    });
    expect(fetchPinnedJson).toHaveBeenNthCalledWith(3, expect.stringContaining(`getListing?uri=${encodeURIComponent(uri)}`), expect.anything());
  });

  it("caps the number of detail requests for search candidates", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({ ok: false, error: "unreachable_url", message: "404" })
      .mockResolvedValueOnce({ ok: true, data: { listings: Array.from({ length: 10 }, (_, index) => ({ uri: `at://did:plc:example/fyi.atstore.listing.detail/${index}` })) } })
      .mockResolvedValue({ ok: false, error: "unreachable_url", message: "404" });

    await expect(lookupAtStoreByDomain("example.com")).resolves.toEqual({ found: false, data: null });
    expect(fetchPinnedJson).toHaveBeenCalledTimes(5);
  });

  it("returns found: false with unavailable when at-store is unreachable", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({ ok: false, error: "connection_failed", message: "timeout" })
      .mockResolvedValueOnce({ ok: false, error: "connection_failed", message: "timeout" });

    await expect(lookupAtStoreByDomain("example.com", "oauth")).resolves.toEqual({
      found: false,
      unavailable: true,
      data: null,
    });
  });
});
