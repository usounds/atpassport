import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import { getSessionUuid } from "@/lib/session";
import { getAssociations, updateAssociation } from "@/lib/models";
import { resolveIdentity } from "@/lib/atproto-server";
import { findVerifiedDomainForHostname, verifyDomain } from "@/lib/security";
import { confirmAppAccess, isAppAccessConfirmed } from "@/lib/app-access";
import { resetRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/session", () => ({ getSessionUuid: vi.fn() }));
vi.mock("@/lib/models", () => ({
  getAssociations: vi.fn(),
  updateAssociation: vi.fn(),
}));
vi.mock("@/lib/atproto-server", () => ({ resolveIdentity: vi.fn() }));
vi.mock("@/lib/security", () => ({
  findVerifiedDomainForHostname: vi.fn(),
  verifyDomain: vi.fn(),
}));
vi.mock("@/lib/app-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/app-access")>();
  return {
    ...actual,
    confirmAppAccess: vi.fn(),
    isAppAccessConfirmed: vi.fn(),
  };
});

const association = {
  uuid: "sess-1",
  did: "did:plc:alice",
  handle: "alice.bsky.social" as `${string}.${string}`,
  pdsUrl: "https://bsky.social",
  createdAt: "now",
};
const verified = {
  domain: "app.example",
  verifiedByDid: "did:plc:owner",
  status: "approved" as const,
  verifiedAt: "now",
  method: "oauth" as const,
  boardingUrl: "https://app.example/callback",
};

function makeReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://atpassport.net/api/authentication/complete", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://atpassport.net",
      Host: "atpassport.net",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/authentication/complete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimit();
    vi.mocked(getSessionUuid).mockResolvedValue("sess-1");
    vi.mocked(getAssociations).mockResolvedValue([association]);
    vi.mocked(updateAssociation).mockResolvedValue(undefined);
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: association.did,
      handle: association.handle,
      pdsUrl: association.pdsUrl,
    });
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(verified);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: "unverified" });
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(false);
    vi.mocked(confirmAppAccess).mockImplementation(async (_uuid, appOrigin) => ({
      appOrigin,
      confirmedAt: "2026-01-01T00:00:00.000Z",
    }));
  });

  it("returns no account callback before explicit first-use confirmation", async () => {
    const res = await POST(makeReq({
      callback: "https://app.example/callback?returnTo=%2Fhome",
      atpstate: "state-1",
      did: association.did,
    }));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: "confirmation_required",
      appOrigin: "https://app.example",
    });
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("saves consent only for confirm=true and returns the selected account with custom params", async () => {
    const res = await POST(makeReq({
      callback: "https://app.example/callback?returnTo=%2Fhome",
      atpstate: "state-1",
      did: association.did,
      confirm: true,
    }));

    expect(res.status).toBe(200);
    expect(confirmAppAccess).toHaveBeenCalledWith("sess-1", "https://app.example");
    const data = await res.json() as { redirectUrl: string };
    const callback = new URL(data.redirectUrl);
    expect(callback.searchParams.get("returnTo")).toBe("/home");
    expect(callback.searchParams.get("username")).toBe("alice.bsky.social");
    expect(callback.searchParams.get("did")).toBe("did:plc:alice");
    expect(callback.searchParams.get("atpstate")).toBe("state-1");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
  });

  it("skips confirmation for the same session and confirmed origin", async () => {
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-2",
      did: association.did,
    }));

    expect(res.status).toBe(200);
    expect(confirmAppAccess).not.toHaveBeenCalled();
    expect(isAppAccessConfirmed).toHaveBeenCalledWith("sess-1", "https://app.example");
  });

  it("does not reuse confirmation for another origin or another session", async () => {
    vi.mocked(isAppAccessConfirmed).mockImplementation(async (uuid, origin) => (
      uuid === "sess-1" && origin === "https://app.example"
    ));
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue({
      ...verified,
      domain: "other.example",
      boardingUrl: "https://other.example/callback",
    });

    const otherOrigin = await POST(makeReq({
      callback: "https://other.example/callback",
      did: association.did,
    }));
    expect(otherOrigin.status).toBe(403);

    vi.mocked(getSessionUuid).mockResolvedValue("sess-2");
    const otherSession = await POST(makeReq({
      callback: "https://app.example/callback",
      did: association.did,
    }));
    expect(otherSession.status).toBe(403);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("requires confirmation even when a direct callback path was modified", async () => {
    const res = await POST(makeReq({
      callback: "https://app.example/modified-callback",
      did: association.did,
    }));
    expect(res.status).toBe(403);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("rejects a DID outside the current session without saving consent", async () => {
    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      did: "did:plc:other",
      confirm: true,
    }));
    expect(res.status).toBe(403);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("rejects automatic Express completion when verification was withdrawn after page render", async () => {
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: "unverified" });
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);

    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-1",
      did: association.did,
      express: true,
    }));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: "verification_required" });
    expect(confirmAppAccess).not.toHaveBeenCalled();
    expect(getAssociations).toHaveBeenCalledWith("sess-1", true);
  });

  it("rejects manual completion from a picker rendered as verified after verification was withdrawn", async () => {
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: "unverified" });
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);

    const stalePicker = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-1",
      did: association.did,
      verified: true,
    }));
    expect(stalePicker.status).toBe(403);
    await expect(stalePicker.json()).resolves.toEqual({ error: "verification_required" });

    const freshManual = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-1",
      did: association.did,
    }));
    expect(freshManual.status).toBe(200);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("allows automatic Express completion while verification and consent remain current", async () => {
    vi.mocked(isAppAccessConfirmed).mockResolvedValue(true);
    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-1",
      did: association.did,
      express: true,
    }));
    expect(res.status).toBe(200);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });

  it("keeps the existing manual unverified-app flow without creating verified-app consent", async () => {
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    const res = await POST(makeReq({
      callback: "https://unverified.example/callback?custom=kept",
      did: association.did,
      confirm: true,
    }));

    expect(res.status).toBe(200);
    expect(confirmAppAccess).not.toHaveBeenCalled();
    const data = await res.json() as { redirectUrl: string };
    expect(new URL(data.redirectUrl).searchParams.get("custom")).toBe("kept");
  });

  it("refreshes identity metadata for add completion before building the callback", async () => {
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: "unverified" });
    vi.mocked(resolveIdentity).mockResolvedValue({
      did: association.did,
      handle: "new.alice.bsky.social",
      pdsUrl: "https://new-pds.example",
    });

    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-add",
      did: association.did,
      refreshIdentity: true,
    }));

    expect(res.status).toBe(200);
    expect(resolveIdentity).toHaveBeenCalledWith(association.did);
    expect(updateAssociation).toHaveBeenCalledWith("sess-1", association.did, {
      handle: "new.alice.bsky.social",
      pdsUrl: "https://new-pds.example",
    });
    const data = await res.json() as { redirectUrl: string };
    const callback = new URL(data.redirectUrl);
    expect(callback.searchParams.get("username")).toBe("new.alice.bsky.social");
    expect(callback.searchParams.get("pdsurl")).toBe("https://new-pds.example");
  });

  it("does not return an add callback when the refreshed identity cannot be resolved", async () => {
    vi.mocked(findVerifiedDomainForHostname).mockResolvedValue(null);
    vi.mocked(verifyDomain).mockReturnValue({ verified: false, reason: "unverified" });
    vi.mocked(resolveIdentity).mockResolvedValue(null);

    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      atpstate: "state-add",
      did: association.did,
      refreshIdentity: true,
    }));

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: "identity_unavailable" });
    expect(updateAssociation).not.toHaveBeenCalled();
  });

  it("rejects cross-site requests", async () => {
    const res = await POST(makeReq({
      callback: "https://app.example/callback",
      did: association.did,
      confirm: true,
    }, { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(confirmAppAccess).not.toHaveBeenCalled();
  });
});
