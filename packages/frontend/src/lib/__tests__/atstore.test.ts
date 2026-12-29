import { describe, expect, it, vi, beforeEach } from "vitest";
import { lookupAtStoreByDomain } from "../atstore";
import { fetchPinnedJson } from "../verification-fetch";

vi.mock("../verification-fetch", () => ({
  fetchPinnedJson: vi.fn(),
}));

describe("atstore lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads listing via getListing and OAuth clientMetadataUrl via getListingAuth", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          listing: {
            uri: "at://did:plc:abc123/fyi.atstore.listing.detail/chronosky",
            name: "Chronosky\u202E",
            tagline: "Schedule Bluesky posts\u200E easily.",
            externalUrl: "https://chronosky.app",
            categorySlug: "tools/scheduling",
          },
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
        categorySlugs: ["tools/scheduling"],
        oauthClientId: "https://chronosky.app/oauth-client-metadata.json",
        externalUrl: "https://chronosky.app/",
      },
    });
  });

  it("falls back to searchListings and rejects mismatched externalUrl host", async () => {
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
              externalUrl: "https://example.com/app",
              appTags: ["social"],
            },
          ],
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
      categorySlugs: [],
      oauthClientId: null,
      externalUrl: "https://example.com/app",
    });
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

  it("returns found: false safely when at-store is unreachable", async () => {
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
