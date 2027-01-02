import { NextRequest, NextResponse } from "next/server";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import type { Handle } from "@atcute/lexicons/syntax";
import { db, SHARE_TOKENS_TABLE_NAME } from "@/lib/db";
import {
  addAssociation,
  getAssociations,
  getSessionAssociationsAndSettings,
  updateAssociation,
  updateExpressLoginSetting,
} from "@/lib/models";
import { createSessionToken, getSessionUuid, SESSION_COOKIE_NAME } from "@/lib/session";

export const dynamic = "force-dynamic";

const SESSION_MAX_AGE = 60 * 60 * 24 * 365;
const SHARE_TOKEN_TTL_SECONDS = 60 * 60 * 24;
const E2E_REVIEW_SHARE_TOKEN = "e2e-review-share-token";
const EXPRESS_TARGET_DID = "did:plc:jay";

const SEED_HANDLES: Array<{ did: string; handle: Handle; pdsUrl: string }> = [
  { did: "did:plc:z72i7hdynmk6r22z27h6tvur", handle: "bsky.app", pdsUrl: "https://bsky.social" },
  { did: "did:plc:jay", handle: "jay.bsky.social", pdsUrl: "https://bsky.social" },
];

function isEnabled(): boolean {
  return process.env.E2E_TEST === "true" && process.env.NODE_ENV !== "production";
}

export async function GET(request: NextRequest) {
  if (!isEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const existingUuid = await getSessionUuid();
    const uuid = existingUuid ?? crypto.randomUUID();

    const existingAssociations = await getAssociations(uuid);
    let added = 0;
    let updated = 0;

    for (const desired of SEED_HANDLES) {
      const existing = existingAssociations.find((item) => item.did === desired.did);
      if (!existing) {
        await addAssociation(uuid, desired.did, desired.handle, desired.pdsUrl);
        added += 1;
      } else if (existing.handle !== desired.handle || existing.pdsUrl !== desired.pdsUrl) {
        await updateAssociation(uuid, desired.did, {
          handle: desired.handle,
          pdsUrl: desired.pdsUrl,
        });
        updated += 1;
      }
    }

    await updateExpressLoginSetting(uuid, true, {
      expressTargetDid: EXPRESS_TARGET_DID,
      expressDelay: "normal",
    });

    const shareExpiresAt = Math.floor(Date.now() / 1000) + SHARE_TOKEN_TTL_SECONDS;
    await db.send(
      new PutCommand({
        TableName: SHARE_TOKENS_TABLE_NAME,
        Item: {
          token: E2E_REVIEW_SHARE_TOKEN,
          targetUuid: uuid,
          expiresAt: shareExpiresAt,
        },
      }),
    );

    const sessionToken = await createSessionToken(uuid);
    const session = await getSessionAssociationsAndSettings(uuid);
    const format = request.nextUrl.searchParams.get("format");

    let response: NextResponse;
    if (format === "json") {
      response = NextResponse.json({
        ok: true,
        uuid,
        added,
        updated,
        handles: session.associations.map((item) => ({
          did: item.did,
          handle: item.handle,
          pdsUrl: item.pdsUrl,
        })),
        expressLogin: session.expressLogin,
        expressTargetDid: session.expressTargetDid,
        expressDelay: session.expressDelay,
        shareToken: E2E_REVIEW_SHARE_TOKEN,
        shareUrl: `/ja/share/${E2E_REVIEW_SHARE_TOKEN}`,
      });
    } else {
      // Keep the redirect relative so the browser stays on the origin it used
      // (localhost vs 127.0.0.1) and keeps the freshly issued session cookie.
      response = new NextResponse(null, {
        status: 307,
        headers: { Location: "/ja/handles" },
      });
    }

    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });

    return response;
  } catch (error) {
    console.error("[api/e2e/seed] Failed to seed E2E review data:", error);
    return NextResponse.json({ error: "Failed to seed E2E review data" }, { status: 500 });
  }
}
