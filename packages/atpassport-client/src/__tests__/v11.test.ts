import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AtPassport, AtPassportError, setAtpstateCookie } from "../core";

const BASE_URL = "https://atpassport.example";
const CALLBACK_URL = "https://rp.example/callback";

function expectCode(err: unknown, code: string) {
  expect(err).toBeInstanceOf(AtPassportError);
  expect((err as AtPassportError).code).toBe(code);
}

describe("AtPassport v1.1.0 high-level API", () => {
  const originalLocation = window.location;
  const originalIdentityCredential = (window as unknown as { IdentityCredential?: unknown }).IdentityCredential;
  const originalCredentials = navigator.credentials;

  beforeEach(() => {
    document.cookie = "atpstate=; Path=/; Max-Age=0";
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        href: CALLBACK_URL,
        origin: "https://rp.example",
        protocol: "https:",
        hostname: "rp.example",
        assign: vi.fn(),
        replace: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    Object.defineProperty(window, "IdentityCredential", { configurable: true, value: originalIdentityCredential });
    Object.defineProperty(navigator, "credentials", { configurable: true, value: originalCredentials });
  });

  describe("start()", () => {
    it("redirects directly and sets cookie when FedCM is disabled", async () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      const result = await passport.start({ customParams: { returnTo: "/home" } });
      expect(result).toBeNull();
      expect(window.location.assign).toHaveBeenCalledTimes(1);
      const assignedUrl = (window.location.assign as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      expect(assignedUrl).toContain(`${BASE_URL}/authentication?`);
      expect(document.cookie).toContain("atpstate=atpstate-");
    });

    it("returns FedCM hint without redirecting when user picks a handle", async () => {
      Object.defineProperty(window, "IdentityCredential", { configurable: true, value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: vi.fn().mockResolvedValue({
            token: JSON.stringify({ v: 1, did: "did:plc:alice123", username: "Alice.Bsky.Social" }),
          }),
        },
      });

      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        fedcm: true,
      });

      const result = await passport.start();
      expect(result?.username).toBe("alice.bsky.social");
      expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("returns null without redirecting when user dismisses FedCM", async () => {
      Object.defineProperty(window, "IdentityCredential", { configurable: true, value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: vi.fn().mockRejectedValue(new DOMException("Dismissed", "AbortError")),
        },
      });

      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        fedcm: true,
      });

      const result = await passport.start();
      expect(result).toBeNull();
      expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("redirects to same-origin fallbackUrl when FedCM fails with NetworkError", async () => {
      Object.defineProperty(window, "IdentityCredential", { configurable: true, value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: {
          get: vi.fn().mockRejectedValue(new DOMException("Offline", "NetworkError")),
        },
      });

      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        fedcm: true,
      });

      const result = await passport.start({ fallbackUrl: "/api/atpassport/login?next=/home" });
      expect(result).toBeNull();
      expect(window.location.assign).toHaveBeenCalledWith("/api/atpassport/login?next=/home");
    });

    it("rejects cross-origin or unsafe fallbackUrl values", async () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      for (const bad of ["https://evil.example/login", "//evil.example/login", "javascript:alert(1)", "/\\evil.example"]) {
        await expect(passport.start({ fallbackUrl: bad })).rejects.toSatisfy((e) => {
          expectCode(e, "invalid_options");
          return true;
        });
      }
    });

    it("enforces requiredParams at runtime when no fallbackUrl is passed", async () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        requiredParams: ["returnTo"],
      });

      await expect(
        passport.start({ customParams: {} as { returnTo: string } }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, "missing_params");
        return true;
      });
    });
  });

  describe("autoStart()", () => {
    it("returns false without redirecting when ?atpstart=1 is absent", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      expect(passport.autoStart({ currentUrl: "https://rp.example/login" })).toBe(false);
      expect(window.location.replace).not.toHaveBeenCalled();
    });

    it("skips FedCM and redirects via location.replace with atpstate cookie when ?atpstart=1", () => {
      const credSpy = vi.fn();
      Object.defineProperty(window, "IdentityCredential", { configurable: true, value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: { get: credSpy },
      });

      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        fedcm: true,
        cookie: { name: "atpstate", secure: false },
      });

      const started = passport.autoStart({
        currentUrl: "https://rp.example/login?atpstart=1",
        customParams: { returnTo: "/dashboard" },
      });
      expect(started).toBe(true);
      expect(credSpy).not.toHaveBeenCalled();
      expect(document.cookie).toContain("atpstate=atpstate-");
      expect(window.location.replace).toHaveBeenCalledTimes(1);
      const target = (window.location.replace as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      expect(target).toContain(`${BASE_URL}/authentication?`);
      expect(target).toContain("returnTo%3D%252Fdashboard");
    });

    it("supports custom param name and same-origin fallbackUrl", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
      });

      expect(
        passport.autoStart({
          param: "via",
          currentUrl: "https://rp.example/login?via=1",
          fallbackUrl: "/api/atpassport/login",
        }),
      ).toBe(true);
      expect(window.location.replace).toHaveBeenCalledWith("/api/atpassport/login");
    });

    it("enforces requiredParams when no fallbackUrl is provided", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        requiredParams: ["returnTo"],
      });

      expect(() =>
        passport.autoStart({
          currentUrl: "https://rp.example/login?atpstart=1",
          customParams: {} as { returnTo: string },
        }),
      ).toThrow(expect.objectContaining({ code: "missing_params" }));
    });
  });

  describe("resolveCallback()", () => {
    it("reads and clears the atpstate cookie and parses standard callbacks synchronously", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      setAtpstateCookie("atpstate-123", { name: "atpstate", secure: false });
      const callback =
        `${CALLBACK_URL}?username=Alice.Bsky.Social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-123&returnTo=/home`;

      const result = passport.resolveCallback({ currentUrl: callback });
      expect(result.username).toBe("alice.bsky.social");
      expect(result.did).toBe("did:plc:alice123");
      expect(result.pdsUrl).toBe("https://bsky.social");
      expect(result.customParams.returnTo).toBe("/home");
      expect(document.cookie).not.toContain("atpstate-123");
    });
  });

  describe("createLoginRedirect()", () => {
    it("creates a 302 response with Location and HttpOnly Set-Cookie", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        requiredParams: ["returnTo"],
      });

      const res = passport.createLoginRedirect({ returnTo: "/home" });
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toContain(`${BASE_URL}/authentication?`);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Set-Cookie")).toContain("__Host-atpstate=atpstate-");
      expect(res.headers.get("Set-Cookie")).toContain("HttpOnly");
    });
  });

  describe("handleCallbackRequest()", () => {
    it("handles GET callback synchronously and returns clear cookie header", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
      });

      const req = new Request(
        `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz`,
        {
          method: "GET",
          headers: { Cookie: "__Host-atpstate=atpstate-xyz" },
        },
      );

      const { result, setCookie } = passport.handleCallbackRequest(req);
      expect(result.username).toBe("alice.bsky.social");
      expect(result.pdsUrl).toBe("https://bsky.social");
      expect(setCookie).toContain("Max-Age=0");
    });

    it("rejects non-GET methods with method_not_allowed", () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const req = new Request(CALLBACK_URL, { method: "POST" });
      expect(() => passport.handleCallbackRequest(req)).toThrow(
        expect.objectContaining({ code: "method_not_allowed" }),
      );
    });
  });
});
