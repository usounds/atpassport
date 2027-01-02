import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { NextRequest } from "next/server";
import { GET } from "../route";
import { SHARE_TOKENS_TABLE_NAME } from "@/lib/db";
import {
  addAssociation,
  getAssociations,
  getSessionAssociationsAndSettings,
  updateAssociation,
  updateExpressLoginSetting,
  type IdentityAssociation,
} from "@/lib/models";
import { createSessionToken, getSessionUuid, SESSION_COOKIE_NAME } from "@/lib/session";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("@/lib/db", () => ({
  db: { send: sendMock },
  SHARE_TOKENS_TABLE_NAME: "AtPassportShareTokens",
}));

vi.mock("@/lib/models", () => ({
  addAssociation: vi.fn(),
  getAssociations: vi.fn(),
  getSessionAssociationsAndSettings: vi.fn(),
  updateAssociation: vi.fn(),
  updateExpressLoginSetting: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  SESSION_COOKIE_NAME: "atpassport_session_v2",
  createSessionToken: vi.fn(),
  getSessionUuid: vi.fn(),
}));

const SESSION_UUID = "sess-uuid";
const NOW_SECONDS = 1_800_000_000;
const SEED_DIDS = ["did:plc:z72i7hdynmk6r22z27h6tvur", "did:plc:jay"];

type AssociationHandle = IdentityAssociation["handle"];

function makeAssociation(overrides: Partial<IdentityAssociation> = {}): IdentityAssociation {
  return {
    uuid: SESSION_UUID,
    did: "did:plc:jay",
    handle: "jay.bsky.social" as AssociationHandle,
    pdsUrl: "https://bsky.social",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRequest(path = "/api/e2e/seed") {
  return new NextRequest(`http://localhost${path}`);
}

describe("GET /api/e2e/seed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.E2E_TEST;
    sendMock.mockResolvedValue(undefined);
    vi.mocked(getSessionUuid).mockResolvedValue(SESSION_UUID);
    vi.mocked(getAssociations).mockResolvedValue([]);
    vi.mocked(addAssociation).mockResolvedValue(makeAssociation());
    vi.mocked(updateAssociation).mockResolvedValue(undefined);
    vi.mocked(updateExpressLoginSetting).mockResolvedValue(undefined);
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
      associations: [],
      expressLogin: true,
      expressTargetDid: null,
      expressDelay: "normal",
    });
    vi.mocked(createSessionToken).mockResolvedValue("signed-session-token");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns 404 when E2E_TEST is unset", async () => {
    const response = await GET(makeRequest());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
    expect(getSessionUuid).not.toHaveBeenCalled();
    expect(addAssociation).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns 404 when NODE_ENV is production even if E2E_TEST is true", async () => {
    vi.stubEnv("E2E_TEST", "true");
    vi.stubEnv("NODE_ENV", "production");

    const response = await GET(makeRequest());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
    expect(getSessionUuid).not.toHaveBeenCalled();
    expect(addAssociation).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sets the session cookie and redirects to /ja/handles with 307", async () => {
    vi.stubEnv("E2E_TEST", "true");

    const response = await GET(makeRequest());

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/ja/handles");

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=signed-session-token`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("SameSite=lax");
    expect(setCookie).toContain("Max-Age=31536000");

    expect(addAssociation).toHaveBeenCalledTimes(2);
    expect(addAssociation).toHaveBeenCalledWith(
      SESSION_UUID,
      "did:plc:z72i7hdynmk6r22z27h6tvur",
      "bsky.app",
      "https://bsky.social",
    );
    expect(addAssociation).toHaveBeenCalledWith(
      SESSION_UUID,
      "did:plc:jay",
      "jay.bsky.social",
      "https://bsky.social",
    );
    expect(updateExpressLoginSetting).toHaveBeenCalledWith(SESSION_UUID, true, {
      expressTargetDid: "did:plc:jay",
      expressDelay: "normal",
    });
    expect(createSessionToken).toHaveBeenCalledWith(SESSION_UUID);
  });

  it("stores the fixed share token for the session with a 24 hour expiry", async () => {
    vi.stubEnv("E2E_TEST", "true");
    vi.spyOn(Date, "now").mockReturnValue(NOW_SECONDS * 1000);

    const response = await GET(makeRequest());

    expect(response.status).toBe(307);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const command = sendMock.mock.calls[0][0];
    expect(command).toBeInstanceOf(PutCommand);
    expect((command as PutCommand).input).toEqual({
      TableName: SHARE_TOKENS_TABLE_NAME,
      Item: {
        token: "e2e-review-share-token",
        targetUuid: SESSION_UUID,
        expiresAt: NOW_SECONDS + 60 * 60 * 24,
      },
    });
  });

  it("does not duplicate associations when seeded again", async () => {
    vi.stubEnv("E2E_TEST", "true");
    const stored: IdentityAssociation[] = [];
    vi.mocked(getAssociations).mockImplementation(async () => [...stored]);
    vi.mocked(addAssociation).mockImplementation(async (uuid, did, handle, pdsUrl) => {
      const association = makeAssociation({ uuid, did, handle, pdsUrl });
      stored.push(association);
      return association;
    });
    vi.mocked(getSessionAssociationsAndSettings).mockImplementation(async () => ({
      associations: [...stored],
      expressLogin: true,
      expressTargetDid: "did:plc:jay",
      expressDelay: "normal",
    }));

    const first = await GET(makeRequest("/api/e2e/seed?format=json"));
    expect(first.status).toBe(200);
    const firstData = (await first.json()) as {
      added: number;
      updated: number;
      handles: Array<{ did: string; handle: string; pdsUrl: string }>;
    };
    expect(firstData.added).toBe(2);
    expect(firstData.updated).toBe(0);
    expect(firstData.handles).toHaveLength(2);
    expect(stored).toHaveLength(2);

    const second = await GET(makeRequest("/api/e2e/seed?format=json"));
    expect(second.status).toBe(200);
    const secondData = (await second.json()) as {
      added: number;
      updated: number;
      handles: Array<{ did: string; handle: string; pdsUrl: string }>;
    };
    expect(secondData.added).toBe(0);
    expect(secondData.updated).toBe(0);
    expect(secondData.handles).toHaveLength(2);
    expect(secondData.handles.map((item) => item.did)).toEqual(SEED_DIDS);
    expect(stored).toHaveLength(2);
    expect(stored.map((item) => item.handle)).toEqual(["bsky.app", "jay.bsky.social"]);
    expect(addAssociation).toHaveBeenCalledTimes(2);
    expect(updateAssociation).not.toHaveBeenCalled();
  });

  it("updates existing associations whose handle or pdsUrl differs", async () => {
    vi.stubEnv("E2E_TEST", "true");
    vi.mocked(getAssociations).mockResolvedValue([
      makeAssociation({
        did: "did:plc:z72i7hdynmk6r22z27h6tvur",
        handle: "old.bsky.social" as AssociationHandle,
        pdsUrl: "https://old.example",
      }),
      makeAssociation({ did: "did:plc:jay" }),
    ]);

    const response = await GET(makeRequest());

    expect(response.status).toBe(307);
    expect(addAssociation).not.toHaveBeenCalled();
    expect(updateAssociation).toHaveBeenCalledTimes(1);
    expect(updateAssociation).toHaveBeenCalledWith(
      SESSION_UUID,
      "did:plc:z72i7hdynmk6r22z27h6tvur",
      { handle: "bsky.app", pdsUrl: "https://bsky.social" },
    );
  });

  it("returns seeding details and the session cookie when format=json is requested", async () => {
    vi.stubEnv("E2E_TEST", "true");
    const associations = [
      makeAssociation({
        did: "did:plc:z72i7hdynmk6r22z27h6tvur",
        handle: "bsky.app" as AssociationHandle,
      }),
      makeAssociation({ did: "did:plc:jay" }),
    ];
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
      associations,
      expressLogin: true,
      expressTargetDid: "did:plc:jay",
      expressDelay: "normal",
    });

    const response = await GET(makeRequest("/api/e2e/seed?format=json"));

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain(
      `${SESSION_COOKIE_NAME}=signed-session-token`,
    );
    await expect(response.json()).resolves.toEqual({
      ok: true,
      uuid: SESSION_UUID,
      added: 2,
      updated: 0,
      handles: [
        { did: "did:plc:z72i7hdynmk6r22z27h6tvur", handle: "bsky.app", pdsUrl: "https://bsky.social" },
        { did: "did:plc:jay", handle: "jay.bsky.social", pdsUrl: "https://bsky.social" },
      ],
      expressLogin: true,
      expressTargetDid: "did:plc:jay",
      expressDelay: "normal",
      shareToken: "e2e-review-share-token",
      shareUrl: "/ja/share/e2e-review-share-token",
    });
  });

  it("returns 500 when seeding fails", async () => {
    vi.stubEnv("E2E_TEST", "true");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getSessionUuid).mockRejectedValue(new Error("db error"));

    const response = await GET(makeRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Failed to seed E2E review data" });
  });
});
