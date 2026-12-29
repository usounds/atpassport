import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVerifiedDomainFromDb } from "../security";
import {
  createHandleAssistToken,
  getPublicRequestOrigin,
  isAllowedPublicHost,
  isFedCmRequest,
  isRegisteredFedCmClient,
  normalizeClientOrigin,
  validateFedCmClient,
} from "../fedcm";

vi.mock("../security");

describe("FedCM helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("recognizes only browser-mediated webidentity requests", () => {
    expect(isFedCmRequest(new Request("https://atpassport.net", {
      headers: { "sec-fetch-dest": "webidentity" },
    }))).toBe(true);
    expect(isFedCmRequest(new Request("https://atpassport.net"))).toBe(false);
  });

  it("uses the public forwarded host for generated FedCM URLs", () => {
    const request = new Request("http://0.0.0.0:3001/fedcm/config.json", {
      headers: {
        host: "internal:3001",
        "x-forwarded-host": "dev.atpassport.net",
        "x-forwarded-proto": "https",
      },
    });

    expect(getPublicRequestOrigin(request)).toBe("https://dev.atpassport.net");
  });

  it("falls back to atpassport.net for untrusted forwarded hosts to prevent open redirects", () => {
    const request = new Request("http://0.0.0.0:3001/fedcm/config.json", {
      headers: {
        host: "internal:3001",
        "x-forwarded-host": "evilsite.com",
        "x-forwarded-proto": "https",
      },
    });

    expect(getPublicRequestOrigin(request)).toBe("https://atpassport.net");
  });

  it("does not allow protocol downgrade or arbitrary subdomains on production hosts", () => {
    const downgradeRequest = new Request("http://0.0.0.0:3001/fedcm/config.json", {
      headers: {
        host: "atpassport.net",
        "x-forwarded-proto": "http",
      },
    });
    expect(getPublicRequestOrigin(downgradeRequest)).toBe("https://atpassport.net");

    const subdomainRequest = new Request("http://0.0.0.0:3001/fedcm/config.json", {
      headers: {
        "x-forwarded-host": "evil.atpassport.net",
        "x-forwarded-proto": "https",
      },
    });
    expect(getPublicRequestOrigin(subdomainRequest)).toBe("https://atpassport.net");
    expect(isAllowedPublicHost("evil.atpassport.net")).toBe(false);
  });

  it("rejects prefix-spoofed loopback hosts such as localhost.attacker.com", () => {
    expect(isAllowedPublicHost("localhost.attacker.com")).toBe(false);
    expect(isAllowedPublicHost("localhost.attacker.com:3000")).toBe(false);
    expect(isAllowedPublicHost("127.0.0.1.attacker.com")).toBe(false);
    expect(isAllowedPublicHost("0.0.0.0.attacker.com")).toBe(false);
    expect(isAllowedPublicHost("[::1].attacker.com")).toBe(false);

    const spoofedRequest = new Request("http://0.0.0.0:3001/fedcm/config.json", {
      headers: {
        "x-forwarded-host": "localhost.attacker.com",
        "x-forwarded-proto": "https",
      },
    });
    expect(getPublicRequestOrigin(spoofedRequest)).toBe("https://atpassport.net");
  });

  it("allows official public hosts and valid development loopback hosts", () => {
    expect(isAllowedPublicHost("atpassport.net")).toBe(true);
    expect(isAllowedPublicHost("dev.atpassport.net")).toBe(true);
    expect(isAllowedPublicHost("preview.atpassport.net")).toBe(true);
    expect(isAllowedPublicHost(" ATPASSPORT.NET ")).toBe(true);

    expect(isAllowedPublicHost("localhost")).toBe(true);
    expect(isAllowedPublicHost("localhost:3001")).toBe(true);
    expect(isAllowedPublicHost("127.0.0.1:3000")).toBe(true);
    expect(isAllowedPublicHost("[::1]:8080")).toBe(true);

    expect(isAllowedPublicHost("localhost:0")).toBe(false);
    expect(isAllowedPublicHost("localhost:65536")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    expect(isAllowedPublicHost("atpassport.net")).toBe(true);
    expect(isAllowedPublicHost("localhost")).toBe(false);
    expect(isAllowedPublicHost("localhost:3001")).toBe(false);
  });

  it("resolves loopback origins in development and rejects invalid ports or production loopback", () => {
    expect(getPublicRequestOrigin(new Request("http://localhost:3001/fedcm/config.json"))).toBe(
      "http://localhost:3001",
    );
    expect(
      getPublicRequestOrigin(
        new Request("http://0.0.0.0:3001/fedcm/config.json", {
          headers: { host: "localhost", "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe("https://localhost");
    expect(
      getPublicRequestOrigin(
        new Request("http://0.0.0.0:3001/fedcm/config.json", {
          headers: { host: "localhost:0" },
        }),
      ),
    ).toBe("https://atpassport.net");

    vi.stubEnv("NODE_ENV", "production");
    expect(
      getPublicRequestOrigin(new Request("http://localhost:3001/fedcm/config.json")),
    ).toBe("https://atpassport.net");
  });

  it.each([
    "javascript:alert(1)",
    "http://example.com",
    "https://user@example.com",
    "https://example.com/path",
    "https://example.com?query=1",
  ])("rejects an invalid client origin", (origin) => {
    expect(normalizeClientOrigin(origin)).toBeNull();
  });

  it("accepts HTTPS origins and development loopback origins", () => {
    expect(normalizeClientOrigin("https://example.com")).toBe("https://example.com");
    expect(normalizeClientOrigin("http://localhost:3000")).toBe("http://localhost:3000");
  });

  it.each(['https://atpassport.net', 'https://dev.atpassport.net', 'https://preview.atpassport.net'])(
    'accepts the official first-party client %s without domain registration', async (origin) => {
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
      await expect(validateFedCmClient(origin, origin)).resolves.toEqual({ origin, registration: null });
      await expect(isRegisteredFedCmClient(origin)).resolves.toBe(true);
      expect(getVerifiedDomainFromDb).not.toHaveBeenCalled();
    },
  );

  it.each(['https://preview.atpassport.net.evil.example', 'https://evil.atpassport.net', 'http://preview.atpassport.net'])(
    'does not grant first-party trust to %s', async (origin) => {
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValue(null);
      await expect(validateFedCmClient(origin, origin)).resolves.toBeNull();
      await expect(isRegisteredFedCmClient(origin)).resolves.toBe(false);
    },
  );

  it('still rejects a mismatched first-party Origin and client ID', async () => {
    await expect(validateFedCmClient('https://preview.atpassport.net', 'https://atpassport.net')).resolves.toBeNull();
  });

  it("accepts an OAuth-verified domain and its subdomains", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockImplementation(async (domain) => (
      domain === "example.com"
        ? { domain, verifiedByDid: "did:plc:1", status: "approved", verifiedAt: "now", method: "oauth" }
        : null
    ));

    await expect(isRegisteredFedCmClient("https://app.example.com")).resolves.toBe(true);
  });

  it.each(["file", "dns"] as const)("does not extend %s verification to subdomains", async (method) => {
    vi.mocked(getVerifiedDomainFromDb).mockImplementation(async (domain) => (
      domain === "example.com"
        ? { domain, verifiedByDid: "did:plc:1", status: "approved", verifiedAt: "now", method }
        : null
    ));

    await expect(isRegisteredFedCmClient("https://app.example.com")).resolves.toBe(false);
  });

  it("requires client ID, Origin, and registration to agree", async () => {
    vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({
      domain: "example.com",
      verifiedByDid: "did:plc:1",
      status: "approved",
      verifiedAt: "now",
    });

    await expect(validateFedCmClient("https://example.com", "https://other.example")).resolves.toBeNull();
    await expect(validateFedCmClient("https://example.com", "https://example.com")).resolves.toEqual({
      origin: "https://example.com",
      registration: {
        domain: "example.com",
        verifiedByDid: "did:plc:1",
        status: "approved",
        verifiedAt: "now",
      },
    });
  });

  it("creates a versioned non-authentication token", () => {
    expect(JSON.parse(createHandleAssistToken("did:plc:1", "alice.example"))).toEqual({
      v: 1,
      did: "did:plc:1",
      username: "alice.example",
    });
  });
});
