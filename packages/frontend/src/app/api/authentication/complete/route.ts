import { NextResponse } from "next/server";
import { getSessionUuid } from "@/lib/session";
import { getAssociations, updateAssociation } from "@/lib/models";
import { resolveIdentity } from "@/lib/atproto-server";
import { findVerifiedDomainForHostname, verifyDomain } from "@/lib/security";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { didSchema } from "@/lib/schemas";
import { getPublicRequestOrigin, normalizeClientOrigin } from "@/lib/fedcm";
import { buildSuccessCallbackUrl, getCallbackUrlError } from "@/lib/callback-url";
import {
  confirmAppAccess,
  isAppAccessConfirmed,
  isRegisteredCallbackUrl,
  normalizeAppOrigin,
} from "@/lib/app-access";

export const dynamic = "force-dynamic";

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "[::1]" || lower.endsWith(".localhost");
}

export async function POST(request: Request) {
  try {
    const originHeader = request.headers.get("origin");
    if (originHeader) {
      const normalizedOrigin = normalizeClientOrigin(originHeader);
      if (!normalizedOrigin || normalizedOrigin !== getPublicRequestOrigin(request)) {
        return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
      }
    }
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite === "cross-site") {
      return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    }

    const ip = getClientIp(request.headers);
    const limit = process.env.E2E_TEST === "true" ? 100 : 30;
    if (await isRateLimited(`api:authentication.complete:ip:${ip}`, limit, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const uuid = await getSessionUuid();
    if (!uuid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (await isRateLimited(`api:authentication.complete:uuid:${uuid}`, limit, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    let body: {
      callback?: unknown;
      atpstate?: unknown;
      did?: unknown;
      confirm?: unknown;
      express?: unknown;
      verified?: unknown;
      refreshIdentity?: unknown;
    };
    try {
      body = await request.json() as typeof body;
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    const callback = typeof body.callback === "string" ? body.callback : "";
    const atpstate = typeof body.atpstate === "string" ? body.atpstate : undefined;
    const did = typeof body.did === "string" ? body.did.trim() : "";
    if (!callback || getCallbackUrlError(callback) || !didSchema.safeParse(did).success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const associations = await getAssociations(uuid, true);
    const association = associations.find((item) => item.did === did);
    if (!association) return NextResponse.json({ error: "forbidden" }, { status: 403 });

    const callbackUrl = new URL(callback);
    const appOrigin = normalizeAppOrigin(callbackUrl.href);
    if (!appOrigin) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

    const verifiedEntry = await findVerifiedDomainForHostname(callbackUrl.hostname);
    let verified = verifiedEntry !== null;
    let reason: string | undefined = verified ? "db" : undefined;
    if (!verified) {
      const result = verifyDomain(callbackUrl.hostname, associations.map((item) => item.handle));
      verified = result.verified;
      reason = result.reason;
    }
    if (reason === "banned") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    if ((body.express === true || body.verified === true) && !verified) {
      return NextResponse.json({ error: "verification_required" }, { status: 403 });
    }

    let registeredCallbackUrl: string | null = null;
    let matchesRegisteredLoginOrigin = false;
    if (verifiedEntry?.boardingUrl) {
      try {
        matchesRegisteredLoginOrigin = new URL(verifiedEntry.boardingUrl).origin === callbackUrl.origin;
        if (isRegisteredCallbackUrl(callback, verifiedEntry.boardingUrl)) {
          registeredCallbackUrl = verifiedEntry.boardingUrl;
        }
      } catch {
        matchesRegisteredLoginOrigin = false;
      }
    }

    const loopback = isLoopbackHostname(callbackUrl.hostname);
    const requiresConfirmation = (verified && !loopback) || matchesRegisteredLoginOrigin;
    const alreadyConfirmed = requiresConfirmation
      ? await isAppAccessConfirmed(uuid, appOrigin)
      : false;
    if (requiresConfirmation && !alreadyConfirmed && body.confirm !== true) {
      return NextResponse.json({ error: "confirmation_required", appOrigin }, { status: 403 });
    }

    let callbackIdentity = association;
    if (body.refreshIdentity === true) {
      const resolved = await resolveIdentity(association.did);
      if (!resolved || resolved.did !== association.did || !resolved.handle || !resolved.pdsUrl) {
        return NextResponse.json({ error: "identity_unavailable" }, { status: 409 });
      }
      callbackIdentity = {
        ...association,
        handle: resolved.handle,
        pdsUrl: resolved.pdsUrl,
      };
      if (resolved.handle !== association.handle || resolved.pdsUrl !== association.pdsUrl) {
        await updateAssociation(uuid, association.did, {
          handle: resolved.handle,
          pdsUrl: resolved.pdsUrl,
        });
      }
    }

    // Validate and construct the exact destination before persisting consent.
    const redirectUrl = buildSuccessCallbackUrl(callback, callbackIdentity, atpstate);
    if (requiresConfirmation && !alreadyConfirmed) {
      await confirmAppAccess(uuid, appOrigin);
    }

    return NextResponse.json(
      { redirectUrl, appOrigin, registeredCallback: registeredCallbackUrl !== null },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[api/authentication/complete] Error:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
