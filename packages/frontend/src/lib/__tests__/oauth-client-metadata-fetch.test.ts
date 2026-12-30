import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  fetchAndValidateOAuthClientMetadata,
  isHostnameAllowedForVerifiedDomain,
  normalizeVerifiedDomainUrl,
  sanitizePlainText,
} from "../oauth-client-metadata-fetch";
import { fetchPinnedJson } from "../verification-fetch";

vi.mock("../verification-fetch", () => ({
  fetchPinnedJson: vi.fn(),
}));

describe("oauth-client-metadata-fetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitizes ASCII/BiDi control characters and truncates by code points", () => {
    expect(sanitizePlainText("Hello\u202E \u0000World\u2066!\n\tTest", 60)).toBe("Hello World! Test");
    expect(sanitizePlainText("あいうえおかきくけこ", 5)).toBe("あいうえお");
  });

  it("enforces exact match for file verification and subdomains for oauth verification", () => {
    expect(isHostnameAllowedForVerifiedDomain("example.com", "example.com", "file")).toBe(true);
    expect(isHostnameAllowedForVerifiedDomain("sub.example.com", "example.com", "file")).toBe(false);
    expect(isHostnameAllowedForVerifiedDomain("sub.example.com", "example.com", "oauth")).toBe(true);
    expect(isHostnameAllowedForVerifiedDomain("evilexample.com", "example.com", "oauth")).toBe(false);
  });

  it("allows subdomains for file/dns verification only when allowSubdomain is enabled", () => {
    expect(isHostnameAllowedForVerifiedDomain("sub.example.com", "example.com", "file", { allowSubdomain: true })).toBe(true);
    expect(isHostnameAllowedForVerifiedDomain("sub.example.com", "example.com", "dns", { allowSubdomain: true })).toBe(true);
    expect(isHostnameAllowedForVerifiedDomain("sub.example.com", "example.com", "dns")).toBe(false);
    expect(isHostnameAllowedForVerifiedDomain("evilexample.com", "example.com", "file", { allowSubdomain: true })).toBe(false);
    expect(isHostnameAllowedForVerifiedDomain("example.com.evil", "example.com", "file", { allowSubdomain: true })).toBe(false);
  });

  it("validates URL options properly", () => {
    expect(normalizeVerifiedDomainUrl("https://example.com/client.json", "example.com", "file", {
      disallowPort: true,
      disallowHash: true,
      requireNonRootPath: true,
    })).toBe("https://example.com/client.json");

    expect(() =>
      normalizeVerifiedDomainUrl("https://sub.example.com/client.json", "example.com", "file"),
    ).toThrow("invalid_url");

    expect(() =>
      normalizeVerifiedDomainUrl("https://example.com:8443/client.json", "example.com", "oauth", {
        disallowPort: true,
      }),
    ).toThrow("invalid_url");

    expect(() =>
      normalizeVerifiedDomainUrl("https://example.com/client.json#frag", "example.com", "oauth", {
        disallowHash: true,
      }),
    ).toThrow("invalid_url");
  });

  it("allows subdomains for file/dns URL normalization only when allowSubdomain is set", () => {
    expect(normalizeVerifiedDomainUrl("https://sub.example.com/client.json", "example.com", "file", {
      allowSubdomain: true,
    })).toBe("https://sub.example.com/client.json");
    expect(normalizeVerifiedDomainUrl("https://api.example.com/client.json", "example.com", "dns", {
      allowSubdomain: true,
    })).toBe("https://api.example.com/client.json");

    expect(() =>
      normalizeVerifiedDomainUrl("https://evilexample.com/client.json", "example.com", "file", {
        allowSubdomain: true,
      }),
    ).toThrow("invalid_url");
    expect(() =>
      normalizeVerifiedDomainUrl("https://sub.example.com/client.json", "example.com", "dns"),
    ).toThrow("invalid_url");
    expect(() =>
      normalizeVerifiedDomainUrl("https://user@sub.example.com/client.json", "example.com", "file", {
        allowSubdomain: true,
      }),
    ).toThrow("invalid_url");
  });

  it("syncs valid metadata, ignores logo_uri, and sanitizes client_name", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        client_id: "https://example.com/oauth-client-metadata.json",
        client_name: "My\u202E App",
        client_uri: "https://example.com",
        policy_uri: "https://example.com/privacy",
        tos_uri: "https://sub.example.com/terms",
        logo_uri: "https://evil.example/tracker.png",
      },
    });

    const result = await fetchAndValidateOAuthClientMetadata(
      "https://example.com/oauth-client-metadata.json",
      "example.com",
      "oauth",
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.oauthClientId).toBe("https://example.com/oauth-client-metadata.json");
      expect(result.metadata.appName).toBe("My App");
      expect(result.metadata.appUrl).toBe("https://example.com/");
      expect(result.metadata.privacyPolicyUrl).toBe("https://example.com/privacy");
      expect(result.metadata.termsOfServiceUrl).toBe("https://sub.example.com/terms");
      expect("logo_uri" in result.metadata).toBe(false);
    }
  });

  it("rejects mismatched client_id and cross-domain policy_uri", async () => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        client_id: "https://other.example/oauth-client-metadata.json",
        client_name: "Spoof",
      },
    });
    await expect(
      fetchAndValidateOAuthClientMetadata("https://example.com/oauth.json", "example.com", "oauth"),
    ).resolves.toEqual(expect.objectContaining({ ok: false, error: "oauth_metadata_invalid" }));

    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        client_id: "https://example.com/oauth.json",
        policy_uri: "https://evil.example/privacy",
      },
    });
    await expect(
      fetchAndValidateOAuthClientMetadata("https://example.com/oauth.json", "example.com", "oauth"),
    ).resolves.toEqual(expect.objectContaining({ ok: false, error: "oauth_metadata_invalid" }));
  });

  it.each(["file", "dns"] as const)("allows subdomain OAuth client_id for %s-verified domains", async (method) => {
    vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
      ok: true,
      data: {
        client_id: "https://api.example.com/oauth.json",
        client_uri: "https://example.com/",
        policy_uri: "https://example.com/privacy",
        tos_uri: "https://example.com/terms",
      },
    });

    const result = await fetchAndValidateOAuthClientMetadata(
      "https://api.example.com/oauth.json",
      "example.com",
      method,
    );

    expect(fetchPinnedJson).toHaveBeenCalledWith("https://api.example.com/oauth.json");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.oauthClientId).toBe("https://api.example.com/oauth.json");
      expect(result.metadata.appUrl).toBe("https://example.com/");
      expect(result.metadata.privacyPolicyUrl).toBe("https://example.com/privacy");
      expect(result.metadata.termsOfServiceUrl).toBe("https://example.com/terms");
    }
  });

  it.each(["file", "dns"] as const)("rejects subdomain metadata URIs for %s-verified domains", async (method) => {
    for (const field of ["client_uri", "policy_uri", "tos_uri"] as const) {
      vi.mocked(fetchPinnedJson).mockResolvedValueOnce({
        ok: true,
        data: {
          client_id: "https://example.com/oauth.json",
          [field]: "https://sub.example.com/resource",
        },
      });
      await expect(
        fetchAndValidateOAuthClientMetadata("https://example.com/oauth.json", "example.com", method),
      ).resolves.toEqual(expect.objectContaining({ ok: false, error: "oauth_metadata_invalid" }));
    }
  });
});
