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
  const originalOpener = window.opener;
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
      },
    });
    Object.defineProperty(window, "opener", {
      configurable: true,
      value: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    Object.defineProperty(window, "opener", { configurable: true, value: originalOpener });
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

    it("rejects atpboarding as a reserved callback parameter", async () => {
      expect(() => new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        requiredParams: ["atpboarding"],
      })).toThrow(AtPassportError);

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      // @ts-expect-error atpboarding is reserved
      expect(() => passport.generateAuthUrl({ atpboarding: "1" })).toThrow(
        expect.objectContaining({ code: "reserved_param" }),
      );
      await expect(
        // @ts-expect-error atpboarding is reserved
        passport.start({ customParams: { atpboarding: "1" } }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, "reserved_param");
        return true;
      });

      const parsed = passport.parseCallback(
        `${CALLBACK_URL}?username=alice.bsky.social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-1&atpboarding=1&foo=bar`,
        "atpstate-1",
      );
      expect(parsed.customParams).toEqual({ foo: "bar" });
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

  describe("resolveCallback()", () => {
    it("reads and clears the atpstate cookie for normal redirect callbacks", async () => {
      const passport = new AtPassport({
        baseUrl: BASE_URL,
        callbackUrl: CALLBACK_URL,
        cookie: { name: "atpstate", secure: false },
      });

      setAtpstateCookie("atpstate-123", { name: "atpstate", secure: false });
      const callback =
        `${CALLBACK_URL}?username=Alice.Bsky.Social&did=did:plc:alice123&pdsurl=https://bsky.social&atpstate=atpstate-123&returnTo=/home`;

      const result = await passport.resolveCallback({ currentUrl: callback });
      expect(result.source).toBe("callback");
      expect(result.username).toBe("alice.bsky.social");
      expect(result.did).toBe("did:plc:alice123");
      if (result.source === "callback") {
        expect(result.pdsUrl).toBe("https://bsky.social");
        expect(result.customParams.returnTo).toBe("/home");
      }
      expect(document.cookie).not.toContain("atpstate-123");
    });

    it("throws boarding_unavailable when window.opener is missing", async () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      await expect(
        passport.resolveCallback({ currentUrl: `${CALLBACK_URL}?atpboarding=1` }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, "boarding_unavailable");
        return true;
      });
    });

    it("registers message listener BEFORE posting ready, ignores spoofed events, and redeems with credentials: omit", async () => {
      const events: string[] = [];
      let capturedNonce = "";

      const origAddEventListener = window.addEventListener.bind(window);
      const addSpy = vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
        if (type === "message") {
          events.push("addEventListener");
        }
        return origAddEventListener(type, listener, options);
      });
      const removeSpy = vi.spyOn(window, "removeEventListener");

      const opener = {
        closed: false,
        postMessage: vi.fn((message: { type: string; nonce: string }, targetOrigin: string) => {
          events.push("postMessage");
          expect(message.type).toBe("atpassport:boarding-ready");
          expect(targetOrigin).toBe(BASE_URL);
          capturedNonce = message.nonce;

          // Wrong source
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: BASE_URL,
              source: window,
              data: { type: "atpassport:boarding-ticket", nonce: capturedNonce, ticket: "wrong-source" },
            }),
          );
          // Wrong origin
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: "https://evil.example",
              source: opener as unknown as Window,
              data: { type: "atpassport:boarding-ticket", nonce: capturedNonce, ticket: "wrong-origin" },
            }),
          );
          // Wrong nonce
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: BASE_URL,
              source: opener as unknown as Window,
              data: { type: "atpassport:boarding-ticket", nonce: "wrong-nonce", ticket: "wrong-nonce" },
            }),
          );
          // Valid message
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: BASE_URL,
              source: opener as unknown as Window,
              data: { type: "atpassport:boarding-ticket", nonce: capturedNonce, ticket: "valid-ticket" },
            }),
          );
        }),
      };

      Object.defineProperty(window, "opener", { configurable: true, value: opener });

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ username: "Alice.Bsky.Social", did: "did:plc:alice123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const result = await passport.resolveCallback({
        currentUrl: `${CALLBACK_URL}?atpboarding=1`,
        fetch: fetchMock,
      });

      expect(events).toEqual(["addEventListener", "postMessage"]);
      expect(addSpy).toHaveBeenCalledWith("message", expect.any(Function));
      expect(removeSpy).toHaveBeenCalledWith("message", expect.any(Function));
      expect(fetchMock).toHaveBeenCalledWith(
        `${BASE_URL}/api/boarding/redeem`,
        expect.objectContaining({
          method: "POST",
          credentials: "omit",
          body: JSON.stringify({ ticket: "valid-ticket" }),
        }),
      );
      expect(result).toEqual({
        source: "boarding",
        username: "alice.bsky.social",
        handle: "alice.bsky.social",
        did: "did:plc:alice123",
        pdsUrl: null,
        atpstate: null,
        customParams: {},
      });
    });

    it("times out with boarding_timeout and removes message listener", async () => {
      const removeSpy = vi.spyOn(window, "removeEventListener");
      const opener = {
        closed: false,
        postMessage: vi.fn(),
      };
      Object.defineProperty(window, "opener", { configurable: true, value: opener });

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      await expect(
        passport.resolveCallback({
          currentUrl: `${CALLBACK_URL}?atpboarding=1`,
          timeoutMs: 25,
        }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, "boarding_timeout");
        return true;
      });
      expect(removeSpy).toHaveBeenCalledWith("message", expect.any(Function));
    });

    it("throws invalid_ticket when redeem returns an error or invalid payload", async () => {
      const opener = {
        closed: false,
        postMessage: vi.fn((message: { nonce: string }) => {
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: BASE_URL,
              source: opener as unknown as Window,
              data: { type: "atpassport:boarding-ticket", nonce: message.nonce, ticket: "bad-ticket" },
            }),
          );
        }),
      };
      Object.defineProperty(window, "opener", { configurable: true, value: opener });

      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      await expect(
        passport.resolveCallback({
          currentUrl: `${CALLBACK_URL}?atpboarding=1`,
          fetch: vi.fn().mockResolvedValue(
            new Response(JSON.stringify({ error: "invalid_ticket" }), { status: 400 }),
          ),
        }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, "invalid_ticket");
        return true;
      });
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
    it("handles GET callback and returns clear cookie header", async () => {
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

      const { result, setCookie } = await passport.handleCallbackRequest(req);
      expect(result.source).toBe("callback");
      expect(result.username).toBe("alice.bsky.social");
      expect(setCookie).toContain("Max-Age=0");
    });

    it("handles POST boarding request with server-to-server origin redeem", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ username: "alice.bsky.social", did: "did:plc:alice123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const body = new URLSearchParams({ atpticket: "ticket-abc" });
      const req = new Request(CALLBACK_URL, {
        method: "POST",
        headers: {
          Origin: BASE_URL,
          "Content-Type": "application/x-www-form-urlencoded",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Dest": "document",
        },
        body,
      });

      const { result, setCookie } = await passport.handleCallbackRequest(req, { fetch: fetchMock });
      expect(setCookie).toBeNull();
      expect(result.source).toBe("boarding");
      expect(result.username).toBe("alice.bsky.social");
      expect(fetchMock).toHaveBeenCalledWith(
        `${BASE_URL}/api/boarding/redeem`,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ ticket: "ticket-abc", origin: "https://rp.example" }),
        }),
      );
    });

    it("rejects POST boarding with invalid Origin or Sec-Fetch headers", async () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const badOriginReq = new Request(CALLBACK_URL, {
        method: "POST",
        headers: { Origin: "https://evil.example", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ atpticket: "ticket-abc" }),
      });
      await expect(passport.handleCallbackRequest(badOriginReq)).rejects.toSatisfy((e) => {
        expectCode(e, "invalid_origin");
        return true;
      });

      const badFetchDestReq = new Request(CALLBACK_URL, {
        method: "POST",
        headers: {
          Origin: BASE_URL,
          "Sec-Fetch-Dest": "iframe",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ atpticket: "ticket-abc" }),
      });
      await expect(passport.handleCallbackRequest(badFetchDestReq)).rejects.toSatisfy((e) => {
        expectCode(e, "invalid_origin");
        return true;
      });
    });

    it("rejects unsupported HTTP methods with method_not_allowed", async () => {
      const passport = new AtPassport({ baseUrl: BASE_URL, callbackUrl: CALLBACK_URL });
      const req = new Request(CALLBACK_URL, { method: "PUT" });
      await expect(passport.handleCallbackRequest(req)).rejects.toSatisfy((e) => {
        expectCode(e, "method_not_allowed");
        return true;
      });
    });
  });
});
