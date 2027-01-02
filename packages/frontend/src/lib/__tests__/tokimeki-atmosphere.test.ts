import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkTokimekiVerification,
  clearTokimekiServicesCache,
  lookupTokimekiAtmosphereByDomain,
} from "../tokimeki-atmosphere";
import { fetchPinnedJson } from "../verification-fetch";

vi.mock("../verification-fetch", () => ({
  fetchPinnedJson: vi.fn(),
}));

describe("tokimeki atmosphere lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearTokimekiServicesCache();
  });

  it("paginates services, skips hidden items, prefers exact host match, and converts icon & localized metadata", async () => {
    const cid = "bafkreieu35thy752p7ztlkuocac5dwqciollnrtyjwajszdmgfe5vdq6gu";
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          services: [
            {
              uri: "at://did:plc:sub/tech.tokimeki.atmosphere.service/sub1",
              did: "did:plc:sub",
              rkey: "sub1",
              host: "app.skyblur.uk",
              pds: "https://pds.example",
              visible: true,
            },
            {
              uri: "at://did:plc:hidden/tech.tokimeki.atmosphere.service/h1",
              did: "did:plc:hidden",
              rkey: "h1",
              host: "skyblur.uk",
              pds: "https://pds.example",
              visible: false,
            },
          ],
          cursor: "page2",
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          services: [
            {
              uri: "at://did:plc:4sm3vprfyl55ui3yhjd7w4po/tech.tokimeki.atmosphere.service/3mup4qzox3i2o",
              did: "did:plc:4sm3vprfyl55ui3yhjd7w4po",
              rkey: "3mup4qzox3i2o",
              host: "skyblur.uk",
              pds: "https://scalycap.us-west.host.bsky.network",
              verifiedBy: "handle",
              visible: true,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          uri: "at://did:plc:4sm3vprfyl55ui3yhjd7w4po/tech.tokimeki.atmosphere.service/3mup4qzox3i2o",
          value: {
            url: "https://skyblur.uk/ja",
            name: "Skyblur\u202E",
            tagline: "Blueskyへ伏せ字を使った文章をポストできます。",
            description: "1行目  スペース保持\n\n\n2行目\u200E\r\n3行目",
            category: "social",
            icon: {
              ref: { $link: cid },
            },
            localized: [
              {
                lang: "EN",
                name: "Skyblur",
                tagline: "Spoiler protection for Bluesky.",
                description: "Line 1  keeps spaces\n\nLine 2\u202E",
              },
              {
                lang: "invalid_lang!",
                name: "Bad",
              },
            ],
          },
        },
      });

    const result = await lookupTokimekiAtmosphereByDomain("skyblur.uk", "oauth");
    expect(result).toEqual({
      found: true,
      data: {
        uri: "at://did:plc:4sm3vprfyl55ui3yhjd7w4po/tech.tokimeki.atmosphere.service/3mup4qzox3i2o",
        name: "Skyblur",
        description: "Blueskyへ伏せ字を使った文章をポストできます。",
        fullDescription: "1行目  スペース保持\n\n2行目\n3行目",
        localized: {
          en: {
            name: "Skyblur",
            description: "Spoiler protection for Bluesky.",
            fullDescription: "Line 1  keeps spaces\n\nLine 2",
          },
        },
        iconUrl: `https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:4sm3vprfyl55ui3yhjd7w4po/${cid}@jpeg`,
        categorySlugs: ["social"],
        externalUrl: "https://skyblur.uk/ja",
        verifiedByDeveloper: true,
      },
    });
    expect(fetchPinnedJson).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("cursor=page2"),
      expect.anything(),
    );
  });

  it("enforces file-verification exact host matching and rejects disallowed record url host", async () => {
    vi.mocked(fetchPinnedJson)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          services: [
            {
              did: "did:plc:sub",
              rkey: "sub1",
              host: "sub.example.com",
              pds: "https://pds.example",
              visible: true,
            },
            {
              did: "did:plc:main",
              rkey: "main1",
              host: "example.com",
              pds: "https://pds.example",
              visible: true,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          value: {
            url: "https://evil.example/phish",
            name: "Evil",
          },
        },
      });

    const result = await lookupTokimekiAtmosphereByDomain("example.com", "file");
    expect(result).toEqual({ found: false, data: null });
    expect(fetchPinnedJson).toHaveBeenCalledTimes(2);
  });

  it("returns unavailable when the service index cannot be fetched", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: false,
      error: "connection_failed",
      message: "timeout",
    });

    await expect(lookupTokimekiAtmosphereByDomain("example.com", "oauth")).resolves.toEqual({
      found: false,
      unavailable: true,
      data: null,
    });
  });

  it("reuses the cached service index within the TTL window", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: { services: [] },
    });

    await lookupTokimekiAtmosphereByDomain("first.example", "oauth");
    await lookupTokimekiAtmosphereByDomain("second.example", "oauth");
    expect(fetchPinnedJson).toHaveBeenCalledTimes(1);
  });

  it("checks verification status directly from getServices without fetching PDS records", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        services: [
          {
            did: "did:plc:verified",
            rkey: "v1",
            host: "skyblur.uk",
            pds: "https://pds.example",
            verifiedBy: "handle",
            visible: true,
          },
          {
            did: "did:plc:unverified",
            rkey: "u1",
            host: "unverified.example",
            pds: "https://pds.example",
            verifiedBy: null,
            visible: true,
          },
        ],
      },
    });

    await expect(checkTokimekiVerification("skyblur.uk", "oauth")).resolves.toEqual({
      checked: true,
      verified: true,
    });
    await expect(checkTokimekiVerification("unverified.example", "oauth")).resolves.toEqual({
      checked: true,
      verified: false,
    });
    expect(fetchPinnedJson).toHaveBeenCalledTimes(1);
  });
});
