// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARDING_READY_MESSAGE_TYPE,
  BOARDING_TICKET_MESSAGE_TYPE,
  buildBoardingLaunchUrl,
  launchPostMessageBoarding,
  submitPostBoardingForm,
} from "../boarding-launcher";

function createMockPopup() {
  return {
    closed: false,
    postMessage: vi.fn(),
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
  };
}

describe("boarding-launcher", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("preserves existing query params when adding atpboarding=1", () => {
    const url = buildBoardingLaunchUrl("https://rp.example/callback?from=dir&lang=ja");
    expect(url.toString()).toBe("https://rp.example/callback?from=dir&lang=ja&atpboarding=1");

    const updated = buildBoardingLaunchUrl("https://rp.example/callback?atpboarding=0");
    expect(updated.toString()).toBe("https://rp.example/callback?atpboarding=1");
  });

  it("returns popup_blocked and removes listener when window.open returns null", async () => {
    const events: string[] = [];
    const origAdd = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
      if (type === "message") events.push("add");
      return origAdd(type, listener, options);
    });
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const fetchMock = vi.fn();
    const outcome = await launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:alice",
      boardingUrl: "https://rp.example/callback",
      fetchImpl: fetchMock,
      openWindow: () => {
        events.push("open");
        return null;
      },
    });

    expect(outcome).toEqual({ ok: false, reason: "popup_blocked" });
    expect(events).toEqual(["add", "open"]);
    expect(removeSpy).toHaveBeenCalledWith("message", expect.any(Function));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles ready arriving BEFORE ticket creation resolves", async () => {
    const popup = createMockPopup();
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
    );
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const promise = launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:alice",
      boardingUrl: "https://rp.example/callback?from=dir",
      fetchImpl: fetchMock,
      openWindow: (url) => {
        expect(url).toBe("https://rp.example/callback?from=dir&atpboarding=1");
        return popup as unknown as Window;
      },
    });

    // Ignored spoofed origin
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: popup as unknown as Window,
        data: { type: BOARDING_READY_MESSAGE_TYPE, nonce: "evil-nonce" },
      }),
    );

    // Legit ready BEFORE ticket fetch finishes
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://rp.example",
        source: popup as unknown as Window,
        data: { type: BOARDING_READY_MESSAGE_TYPE, nonce: "nonce-early" },
      }),
    );
    expect(popup.postMessage).not.toHaveBeenCalled();

    // Now fetch finishes
    resolveFetch(new Response(JSON.stringify({ ticket: "ticket-1" }), { status: 200 }));

    const outcome = await promise;
    expect(outcome).toEqual({ ok: true });
    expect(popup.postMessage).toHaveBeenCalledWith(
      { type: BOARDING_TICKET_MESSAGE_TYPE, ticket: "ticket-1", nonce: "nonce-early" },
      "https://rp.example",
    );
    expect(removeSpy).toHaveBeenCalledWith("message", expect.any(Function));
  });

  it("handles ticket arriving BEFORE ready and isolates rapid concurrent launches", async () => {
    const popup1 = createMockPopup();
    const popup2 = createMockPopup();
    let callCount = 0;

    const p1 = launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:alice",
      boardingUrl: "https://rp.example/callback",
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ ticket: "ticket-A" }), { status: 200 })),
      openWindow: () => {
        callCount += 1;
        return popup1 as unknown as Window;
      },
    });

    const p2 = launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:bob",
      boardingUrl: "https://rp.example/callback",
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ ticket: "ticket-B" }), { status: 200 })),
      openWindow: () => {
        callCount += 1;
        return popup2 as unknown as Window;
      },
    });

    expect(callCount).toBe(2);
    // Allow fetches to resolve before ready events arrive
    await Promise.resolve();
    await Promise.resolve();

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://rp.example",
        source: popup2 as unknown as Window,
        data: { type: BOARDING_READY_MESSAGE_TYPE, nonce: "nonce-2" },
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://rp.example",
        source: popup1 as unknown as Window,
        data: { type: BOARDING_READY_MESSAGE_TYPE, nonce: "nonce-1" },
      }),
    );

    expect(await Promise.all([p1, p2])).toEqual([{ ok: true }, { ok: true }]);
    expect(popup1.postMessage).toHaveBeenCalledWith(
      { type: BOARDING_TICKET_MESSAGE_TYPE, ticket: "ticket-A", nonce: "nonce-1" },
      "https://rp.example",
    );
    expect(popup2.postMessage).toHaveBeenCalledWith(
      { type: BOARDING_TICKET_MESSAGE_TYPE, ticket: "ticket-B", nonce: "nonce-2" },
      "https://rp.example",
    );
  });

  it("cleans up on timeout and create failure", async () => {
    const popupTimeout = createMockPopup();
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const timeoutOutcome = await launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:alice",
      boardingUrl: "https://rp.example/callback",
      timeoutMs: 20,
      fetchImpl: () => new Promise<Response>(() => {}),
      openWindow: () => popupTimeout as unknown as Window,
    });
    expect(timeoutOutcome).toEqual({ ok: false, reason: "timeout" });

    const popupFail = createMockPopup();
    const failOutcome = await launchPostMessageBoarding({
      domain: "rp.example",
      did: "did:plc:alice",
      boardingUrl: "https://rp.example/callback",
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 })),
      openWindow: () => popupFail as unknown as Window,
    });
    expect(failOutcome).toEqual({ ok: false, reason: "create_failed", errorCode: "rate_limited" });
    expect(popupFail.close).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalled();
  });

  it("submits a hidden same-origin POST form to /api/boarding/post", () => {
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(function (this: HTMLFormElement) {
      expect(this.method.toUpperCase()).toBe("POST");
      expect(this.getAttribute("action")).toBe("/api/boarding/post");
      expect((this.querySelector('input[name="domain"]') as HTMLInputElement).value).toBe("rp.example");
      expect((this.querySelector('input[name="did"]') as HTMLInputElement).value).toBe("did:plc:alice");
    });

    submitPostBoardingForm({ domain: "rp.example", did: "did:plc:alice" });
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('form[action="/api/boarding/post"]')).toBeNull();
  });
});
