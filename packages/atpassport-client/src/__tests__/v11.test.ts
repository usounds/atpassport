import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AtPassport, AtPassportError, setAtpstateCookie } from "../core";

const BASE_URL = "https://atpassport.example";
const CALLBACK_URL = "https://rp.example/callback";
const BOARDING_TOKEN = "a".repeat(43);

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

  describe("startIfRequested()", () => {
    it("returns false without redirecting when ?iss=${BASE_URL}&login_hint=alice.bsky.social is absent", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      expect(passport.startIfRequested({ currentUrl: CALLBACK_URL })).toBe(false);
      expect(window.location.replace).not.toHaveBeenCalled();
    });

    it("skips FedCM and redirects via location.replace with atpstate cookie on ?iss=${BASE_URL}&login_hint=alice.bsky.social", () => {
      const credSpy = vi.fn();
      Object.defineProperty(window, "IdentityCredential", { configurable: true, value: class IdentityCredential {} });
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: { get: credSpy },
      });

      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&boarding_token=${BOARDING_TOKEN}`,
        fedcm: true,
        cookie: { name: "atpstate", secure: false },
      });

      const started = passport.startIfRequested({
        currentUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&boarding_token=${BOARDING_TOKEN}`,
        customParams: { returnTo: "/dashboard" },
      });
      expect(started).toBe(true);
      expect(credSpy).not.toHaveBeenCalled();
      expect(document.cookie).toContain("atpstate=atpstate-");
      expect(window.location.replace).toHaveBeenCalledTimes(1);
      const target = (window.location.replace as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      expect(target).toContain(`${BASE_URL}/authentication?`);
      expect(target).toContain("returnTo%3D%252Fdashboard");
      // login_hint must be stripped from the callback URL to prevent redirect loops
      expect(new URL(target).searchParams.get("login_hint")).toBe("alice.bsky.social");
      expect(new URL(target).searchParams.get("boarding_token")).toBe(BOARDING_TOKEN);
      const callback = new URL(new URL(target).searchParams.get("callback")!);
      expect(callback.searchParams.has("login_hint")).toBe(false);
      expect(callback.searchParams.has("boarding_token")).toBe(false);
    });

    it("supports same-origin fallbackUrl on ?iss=${BASE_URL}&login_hint=alice.bsky.social", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
      });

      expect(
        passport.startIfRequested({
          currentUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&boarding_token=${BOARDING_TOKEN}`,
          fallbackUrl: "/api/atpassport/login",
        }),
      ).toBe(true);
      expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining("/api/atpassport/login?iss="));
      expect(new URL((window.location.replace as ReturnType<typeof vi.fn>).mock.calls[0][0]).searchParams.get("boarding_token")).toBe(BOARDING_TOKEN);
    });

    it("allows normal callbacks and cancel callbacks to proceed to resolveCallback()", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      // Normal callback
      setAtpstateCookie("atpstate-ok", { name: "atpstate", secure: false });
      const normalUrl =
        `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-ok`;
      expect(passport.startIfRequested({ currentUrl: normalUrl })).toBe(false);
      expect(passport.resolveCallback({ currentUrl: normalUrl }).username).toBe("alice.bsky.social");

      // Cancel callback
      setAtpstateCookie("atpstate-cancel", { name: "atpstate", secure: false });
      const cancelUrl = `${CALLBACK_URL}?error=access_denied&atpstate=atpstate-cancel`;
      expect(passport.startIfRequested({ currentUrl: cancelUrl })).toBe(false);
      expect(() => passport.resolveCallback({ currentUrl: cancelUrl })).toThrow(
        expect.objectContaining({ code: "access_denied" }),
      );

      // No params -> returns false, resolveCallback throws missing_state
      expect(passport.startIfRequested({ currentUrl: CALLBACK_URL })).toBe(false);
      expect(() => passport.resolveCallback({ currentUrl: CALLBACK_URL })).toThrow(
        expect.objectContaining({ code: "missing_state" }),
      );
    });

    it("rejects mixed, invalid, duplicate, or mismatched ?login_hint requests", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
      });

      for (const bad of [
        `${CALLBACK_URL}?login_hint=alice.bsky.social`,
        `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&login_hint=bob.example`,

        `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&atpstate=abc`,
        `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&username=alice.bsky.social`,
        `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&error=access_denied`,
        `${CALLBACK_URL}?iss=https://evil.example`,
        `${CALLBACK_URL}?iss=${BASE_URL}&iss=${BASE_URL}`,
        `${CALLBACK_URL}?iss=${BASE_URL}&boarding_token=short`,
        `${CALLBACK_URL}?iss=${BASE_URL}&boarding_token=${BOARDING_TOKEN}&boarding_token=${BOARDING_TOKEN}`,
      ]) {
        expect(() => passport.startIfRequested({ currentUrl: bad })).toThrow(
          expect.objectContaining({ code: "invalid_callback" }),
        );
        expect(() => passport.parseCallback(bad, "expected")).toThrow(
          expect.objectContaining({ code: "invalid_callback" }),
        );
      }

      expect(() => passport.startIfRequested({ currentUrl: `https://evil.example/callback?iss=${BASE_URL}&login_hint=alice.bsky.social` })).toThrow(
        expect.objectContaining({ code: "callback_mismatch" }),
      );
      expect(() => passport.startIfRequested({ currentUrl: `https://rp.example/other?iss=${BASE_URL}&login_hint=alice.bsky.social` })).toThrow(
        expect.objectContaining({ code: "callback_mismatch" }),
      );
    });

    it("enforces requiredParams when no fallbackUrl is provided", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        requiredParams: ["returnTo"],
      });

      expect(() =>
        passport.startIfRequested({
          currentUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social`,
          customParams: {} as { returnTo: string },
        }),
      ).toThrow(expect.objectContaining({ code: "missing_params" }));
    });
  });

  describe("createStartRedirectIfRequested()", () => {
    it("returns a 302 redirect Response for ?iss=${BASE_URL}&login_hint=alice.bsky.social and strips login_hint from callbackUrl", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&boarding_token=${BOARDING_TOKEN}`,
        requiredParams: ["returnTo"],
      });

      const req = new Request(`${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&boarding_token=${BOARDING_TOKEN}`, { method: "GET" });
      const res = passport.createStartRedirectIfRequested(req, { returnTo: "/home" });
      expect(res).not.toBeNull();
      expect(res!.status).toBe(302);
      const location = res!.headers.get("Location")!;
      expect(location).toContain(`${BASE_URL}/authentication?`);
      expect(new URL(location).searchParams.get("login_hint")).toBe("alice.bsky.social");
      expect(new URL(location).searchParams.get("boarding_token")).toBe(BOARDING_TOKEN);
      const callback = new URL(new URL(location).searchParams.get("callback")!);
      expect(callback.searchParams.has("login_hint")).toBe(false);
      expect(callback.searchParams.has("boarding_token")).toBe(false);
      expect(res!.headers.get("Cache-Control")).toBe("no-store");
      expect(res!.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res!.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
      expect(res!.headers.get("Set-Cookie")).toContain("__Host-atpstate=atpstate-");
      expect(res!.headers.get("Set-Cookie")).toContain("HttpOnly");
    });

    it("returns null for normal, cancel, and empty callback requests", () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });

      const normalReq = new Request(
        `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz`,
        { method: "GET", headers: { Cookie: "__Host-atpstate=atpstate-xyz" } },
      );
      expect(passport.createStartRedirectIfRequested(normalReq)).toBeNull();
      expect(passport.handleCallbackRequest(normalReq).result.username).toBe("alice.bsky.social");

      const cancelReq = new Request(
        `${CALLBACK_URL}?error=access_denied&atpstate=atpstate-xyz`,
        { method: "GET", headers: { Cookie: "__Host-atpstate=atpstate-xyz" } },
      );
      expect(passport.createStartRedirectIfRequested(cancelReq)).toBeNull();
      expect(() => passport.handleCallbackRequest(cancelReq)).toThrow(
        expect.objectContaining({ code: "access_denied" }),
      );

      const emptyReq = new Request(CALLBACK_URL, { method: "GET" });
      expect(passport.createStartRedirectIfRequested(emptyReq)).toBeNull();
      expect(() => passport.handleCallbackRequest(emptyReq)).toThrow(
        expect.objectContaining({ code: "missing_state" }),
      );
    });

    it("rejects mixed/invalid ?login_hint, mismatched callback, and non-GET methods", () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });

      expect(() =>
        passport.createStartRedirectIfRequested(new Request(`${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social&atpstate=abc`)),
      ).toThrow(expect.objectContaining({ code: "invalid_callback" }));
      expect(() =>
        passport.createStartRedirectIfRequested(new Request(`https://rp.example/other?iss=${BASE_URL}&login_hint=alice.bsky.social`)),
      ).toThrow(expect.objectContaining({ code: "callback_mismatch" }));
      expect(() =>
        passport.createStartRedirectIfRequested(new Request(`${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social`, { method: "POST" })),
      ).toThrow(expect.objectContaining({ code: "method_not_allowed" }));
    });
  });

  describe("reserved direct-login parameters", () => {
    it("rejects login_hint and boarding_token in requiredParams and customParams", () => {
      expect(() =>
        new AtPassport({
          baseUrl: BASE_URL,
          callbackUrl: CALLBACK_URL,
          requiredParams: ["login_hint"] as unknown as readonly string[],
        }),
      ).toThrow(expect.objectContaining({ code: "reserved_param" }));

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      expect(() =>
        passport.generateAuthUrl({ login_hint: "1" } as unknown as Record<string, string>),
      ).toThrow(expect.objectContaining({ code: "reserved_param" }));
      expect(() =>
        passport.generateAuthUrl({ boarding_token: BOARDING_TOKEN } as unknown as Record<string, string>),
      ).toThrow(expect.objectContaining({ code: "reserved_param" }));
      expect(() =>
        new AtPassport({
          baseUrl: BASE_URL,
          callbackUrl: CALLBACK_URL,
          requiredParams: ["boarding_token"] as unknown as readonly string[],
        }),
      ).toThrow(expect.objectContaining({ code: "reserved_param" }));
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
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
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

  describe("embedded frame protection", () => {
    const originalSelfDescriptor = Object.getOwnPropertyDescriptor(window, "self");

    afterEach(() => {
      if (originalSelfDescriptor) {
        Object.defineProperty(window, "self", originalSelfDescriptor);
      }
    });

    it.each(["iframe", "frame", "fencedframe", "embed", "object", " IFRAME "])(
      "rejects server requests with Sec-Fetch-Dest: %s",
      (dest) => {
        const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
        const startReq = new Request(
          `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social`,
          { method: "GET", headers: { "Sec-Fetch-Dest": dest } },
        );
        expect(() => passport.createStartRedirectIfRequested(startReq)).toThrow(
          expect.objectContaining({ code: "embedded_context" }),
        );

        const callbackReq = new Request(
          `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz`,
          {
            method: "GET",
            headers: {
              Cookie: "__Host-atpstate=atpstate-xyz",
              "Sec-Fetch-Dest": dest,
            },
          },
        );
        expect(() => passport.handleCallbackRequest(callbackReq)).toThrow(
          expect.objectContaining({ code: "embedded_context" }),
        );
      },
    );

    it("allows server requests with Sec-Fetch-Dest: document or omitted header", () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const startReq = new Request(
        `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social`,
        { method: "GET", headers: { "Sec-Fetch-Dest": "document" } },
      );
      expect(passport.createStartRedirectIfRequested(startReq)?.status).toBe(302);

      const callbackReq = new Request(
        `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz`,
        {
          method: "GET",
          headers: {
            Cookie: "__Host-atpstate=atpstate-xyz",
            "Sec-Fetch-Dest": "document",
          },
        },
      );
      expect(passport.handleCallbackRequest(callbackReq).result.username).toBe("alice.bsky.social");
    });

    it("rejects start(), startIfRequested(), and resolveCallback() when framed without redirecting or clearing cookies", async () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });
      setAtpstateCookie("atpstate-keep", { name: "atpstate", secure: false });

      Object.defineProperty(window, "self", {
        configurable: true,
        get: () => ({} as Window & typeof globalThis),
      });

      await expect(passport.start()).rejects.toSatisfy((err) => {
        expectCode(err, "embedded_context");
        return true;
      });
      expect(window.location.assign).not.toHaveBeenCalled();

      expect(() =>
        passport.startIfRequested({ currentUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social` }),
      ).toThrow(expect.objectContaining({ code: "embedded_context" }));
      expect(window.location.replace).not.toHaveBeenCalled();

      expect(() =>
        passport.resolveCallback({
          currentUrl: `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-keep`,
        }),
      ).toThrow(expect.objectContaining({ code: "embedded_context" }));
      expect(document.cookie).toContain("atpstate=atpstate-keep");
    });

    it("treats SecurityError when checking frame ancestry as embedded", async () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });
      setAtpstateCookie("atpstate-keep", { name: "atpstate", secure: false });

      Object.defineProperty(window, "self", {
        configurable: true,
        get: () => {
          throw new DOMException("Blocked a frame with origin", "SecurityError");
        },
      });

      await expect(passport.start()).rejects.toSatisfy((err) => {
        expectCode(err, "embedded_context");
        return true;
      });
      expect(() =>
        passport.startIfRequested({ currentUrl: `${CALLBACK_URL}?iss=${BASE_URL}&login_hint=alice.bsky.social` }),
      ).toThrow(expect.objectContaining({ code: "embedded_context" }));
      expect(() =>
        passport.resolveCallback({
          currentUrl: `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-keep`,
        }),
      ).toThrow(expect.objectContaining({ code: "embedded_context" }));
      expect(document.cookie).toContain("atpstate=atpstate-keep");
    });
  });

  describe("HTTP loopback cookie defaults & clearAtpstateCookie()", () => {
    it.each([
      "http://localhost:3000/callback",
      "http://127.0.0.1:3000/callback",
      "http://[::1]:3000/callback",
    ])("auto-switches cookie defaults to plain-http atpstate for %s", (loopbackUrl) => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: loopbackUrl });

      const redirect = passport.createLoginRedirect();
      const setCookie = redirect.headers.get("Set-Cookie")!;
      expect(setCookie).toMatch(/^atpstate=atpstate-/);
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("SameSite=Lax");
      expect(setCookie).not.toContain("__Host-");
      expect(setCookie).not.toContain("Secure");

      const state = new URL(redirect.headers.get("Location")!).searchParams.get("atpstate")!;
      const req = new Request(
        `${loopbackUrl}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=http://127.0.0.1:2583&atpstate=${state}`,
        { method: "GET", headers: { Cookie: `atpstate=${state}` } },
      );
      const handled = passport.handleCallbackRequest(req);
      expect(handled.result.username).toBe("alice.bsky.social");
      expect(handled.setCookie).toBe("atpstate=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
      expect(passport.clearAtpstateCookie()).toBe("atpstate=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
      expect(passport.clearAtpstateCookie({ httpOnly: false })).toBe("atpstate=; Path=/; Max-Age=0; SameSite=Lax");
    });

    it("supports browser start() and resolveCallback() on http://localhost without cookie option", async () => {
      const localhostCallback = "http://localhost:3000/callback";
      Object.defineProperty(window, "location", {
        configurable: true,
        value: {
          href: localhostCallback,
          origin: "http://localhost:3000",
          protocol: "http:",
          hostname: "localhost",
          assign: vi.fn(),
          replace: vi.fn(),
        },
      });

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: localhostCallback });
      await passport.start();
      expect(window.location.assign).toHaveBeenCalledTimes(1);
      const assigned = new URL((window.location.assign as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      const state = assigned.searchParams.get("atpstate")!;
      expect(document.cookie).toContain(`atpstate=${state}`);

      const result = passport.resolveCallback({
        currentUrl: `${localhostCallback}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=http://localhost:2583&atpstate=${state}`,
      });
      expect(result.username).toBe("alice.bsky.social");
      expect(document.cookie).not.toContain(state);
    });

    it("keeps __Host-atpstate and Secure for https://localhost", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: "https://localhost:3000/callback",
      });
      const setCookie = passport.createLoginRedirect().headers.get("Set-Cookie")!;
      expect(setCookie).toMatch(/^__Host-atpstate=atpstate-/);
      expect(setCookie).toContain("Secure");
      expect(passport.clearAtpstateCookie()).toBe(
        "__Host-atpstate=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
      );
    });

    it("preserves HTTP loopback defaults when partial cookie options are provided", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: "http://localhost:3000/callback",
        cookie: { maxAge: 120 },
      });
      const setCookie = passport.createLoginRedirect().headers.get("Set-Cookie")!;
      expect(setCookie).toMatch(/^atpstate=atpstate-/);
      expect(setCookie).toContain("Max-Age=120");
      expect(setCookie).not.toContain("__Host-");
      expect(setCookie).not.toContain("Secure");
    });

    it("reflects custom cookie options in clearAtpstateCookie()", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "custom_state", path: "/auth/callback", domain: "rp.example" },
      });
      expect(passport.clearAtpstateCookie()).toBe(
        "custom_state=; Path=/auth/callback; Max-Age=0; Domain=rp.example; HttpOnly; Secure; SameSite=Lax",
      );
    });
  });

  describe("trustCallbackOrigin", () => {
    it("resolves pathname and search against callbackUrl.origin when enabled", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        trustCallbackOrigin: true,
      });

      const startReq = new Request(
        `http://0.0.0.0:3000/callback?iss=${BASE_URL}&login_hint=alice.bsky.social`,
        { method: "GET", headers: { "X-Forwarded-Host": "evil.example" } },
      );
      const res = passport.createStartRedirectIfRequested(startReq);
      expect(res).not.toBeNull();
      expect(res!.status).toBe(302);
      const location = new URL(res!.headers.get("Location")!);
      expect(location.searchParams.get("callback")).toBe(CALLBACK_URL);
      expect(location.searchParams.get("login_hint")).toBe("alice.bsky.social");

      const callbackReq = new Request(
        "http://0.0.0.0:3000/callback?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz",
        {
          method: "GET",
          headers: {
            Cookie: "__Host-atpstate=atpstate-xyz",
            "X-Forwarded-Host": "evil.example",
          },
        },
      );
      expect(passport.handleCallbackRequest(callbackReq).result.username).toBe("alice.bsky.social");
    });

    it("still rejects mismatched and protocol-relative pathnames when enabled", () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        trustCallbackOrigin: true,
      });

      for (const badUrl of [
        `http://0.0.0.0:3000/other?iss=${BASE_URL}&login_hint=alice.bsky.social`,
        `http://0.0.0.0:3000//evil.example/callback?iss=${BASE_URL}&login_hint=alice.bsky.social`,
      ]) {
        expect(() => passport.createStartRedirectIfRequested(new Request(badUrl))).toThrow(
          expect.objectContaining({ code: "callback_mismatch" }),
        );
      }

      for (const badUrl of [
        "http://0.0.0.0:3000/other?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz",
        "http://0.0.0.0:3000//evil.example/callback?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz",
      ]) {
        expect(() =>
          passport.handleCallbackRequest(
            new Request(badUrl, { headers: { Cookie: "__Host-atpstate=atpstate-xyz" } }),
          ),
        ).toThrow(expect.objectContaining({ code: "callback_mismatch" }));
      }
    });

    it("rejects mismatched request origin when omitted or false", () => {
      for (const opt of [undefined, false] as const) {
        const passport = new AtPassport({
          baseUrl: BASE_URL,
          callbackUrl: CALLBACK_URL,
          ...(opt !== undefined ? { trustCallbackOrigin: opt } : {}),
        });
        expect(() =>
          passport.createStartRedirectIfRequested(
            new Request(`http://0.0.0.0:3000/callback?iss=${BASE_URL}&login_hint=alice.bsky.social`),
          ),
        ).toThrow(expect.objectContaining({ code: "callback_mismatch" }));
        expect(() =>
          passport.handleCallbackRequest(
            new Request(
              "http://0.0.0.0:3000/callback?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-xyz",
              { headers: { Cookie: "__Host-atpstate=atpstate-xyz" } },
            ),
          ),
        ).toThrow(expect.objectContaining({ code: "callback_mismatch" }));
      }
    });

    it("rejects non-boolean trustCallbackOrigin", () => {
      expect(() =>
        new AtPassport({
          baseUrl: BASE_URL,
          callbackUrl: CALLBACK_URL,
          trustCallbackOrigin: "true" as unknown as boolean,
        }),
      ).toThrow(expect.objectContaining({ code: "invalid_options" }));
    });
  });
});
