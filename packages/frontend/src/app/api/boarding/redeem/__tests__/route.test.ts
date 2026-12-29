import { describe, expect, it, vi, beforeEach } from "vitest";
import { OPTIONS, POST } from "../route";
import { isRegisteredFedCmClient } from "@/lib/fedcm";
import { redeemBoardingTicket } from "@/lib/boarding";
import { resetRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/fedcm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fedcm")>();
  return {
    ...actual,
    isRegisteredFedCmClient: vi.fn(),
  };
});

vi.mock("@/lib/boarding", () => ({
  redeemBoardingTicket: vi.fn(),
}));

describe("/api/boarding/redeem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
  });

  it("handles OPTIONS with exact verified origin and no credentials or wildcard", async () => {
    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(true);
    const req = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "OPTIONS",
      headers: { origin: "https://skyblur.uk" },
    });
    const res = await OPTIONS(req);
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://skyblur.uk");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");

    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(false);
    const badReq = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "OPTIONS",
      headers: { origin: "https://evil.example" },
    });
    const badRes = await OPTIONS(badReq);
    expect(badRes.status).toBe(403);
    expect(badRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("redeems valid ticket for browser POST and returns strict CORS headers", async () => {
    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(true);
    vi.mocked(redeemBoardingTicket).mockResolvedValueOnce({
      username: "alice.bsky.social",
      did: "did:plc:alice",
    });

    const req = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "POST",
      headers: { origin: "https://skyblur.uk", "content-type": "application/json" },
      body: JSON.stringify({ ticket: "a".repeat(43) }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://skyblur.uk");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    await expect(res.json()).resolves.toEqual({
      username: "alice.bsky.social",
      did: "did:plc:alice",
    });
  });

  it("supports server-to-server POST using body.origin", async () => {
    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(true);
    vi.mocked(redeemBoardingTicket).mockResolvedValueOnce({
      username: "alice.bsky.social",
      did: "did:plc:alice",
    });

    const req = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket: "a".repeat(43), origin: "https://skyblur.uk" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("rejects invalid origin or consumed/expired ticket", async () => {
    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(false);
    const badOrigin = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ ticket: "a".repeat(43) }),
    });
    expect((await POST(badOrigin)).status).toBe(403);

    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(true);
    const mismatchedBodyOrigin = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "POST",
      headers: { origin: "https://skyblur.uk", "content-type": "application/json" },
      body: JSON.stringify({ ticket: "a".repeat(43), origin: "https://other.example" }),
    });
    expect((await POST(mismatchedBodyOrigin)).status).toBe(403);

    vi.mocked(isRegisteredFedCmClient).mockResolvedValueOnce(true);
    vi.mocked(redeemBoardingTicket).mockResolvedValueOnce(null);
    const badTicket = new Request("https://atpassport.net/api/boarding/redeem", {
      method: "POST",
      headers: { origin: "https://skyblur.uk", "content-type": "application/json" },
      body: JSON.stringify({ ticket: "a".repeat(43) }),
    });
    const res = await POST(badTicket);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "invalid_ticket" });
  });
});
