import { hasReservedBoardingParam } from "@/lib/boarding-url";
import { NextResponse } from "next/server";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { didSchema, domainSchema } from "@/lib/schemas";
import { getPublicRequestOrigin, normalizeClientOrigin } from "@/lib/fedcm";
import { isHostnameAllowedForVerifiedDomain } from "@/lib/oauth-client-metadata-fetch";
import { confirmAppAccess, createBoardingToken, isAppAccessConfirmed, normalizeAppOrigin } from "@/lib/app-access";

export const dynamic = "force-dynamic";

function parseBoardingTarget(
  boardingUrl: string,
  verifiedDomain: string,
  method: "oauth" | "file" | "dns",
): URL | null {
  try {
    const parsed = new URL(boardingUrl);
    if (parsed.username || parsed.password || parsed.hash || hasReservedBoardingParam(parsed)) {
      return null;
    }
    const isDev = process.env.NODE_ENV !== "production";
    const isLoopback =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]" ||
      parsed.hostname.endsWith(".localhost");

    if (parsed.protocol !== "https:" && !(isDev && parsed.protocol === "http:" && isLoopback)) {
      return null;
    }
    if (!isLoopback && !isHostnameAllowedForVerifiedDomain(parsed.hostname, verifiedDomain, method, { allowSubdomain: true })) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const originHeader = request.headers.get("origin");
    if (originHeader) {
      const normalizedOrigin = normalizeClientOrigin(originHeader);
      const expectedOrigin = getPublicRequestOrigin(request);
      if (!normalizedOrigin || normalizedOrigin !== expectedOrigin) {
        return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
      }
    }

    if (request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    }

    const ip = getClientIp(request.headers);
    const limit = process.env.E2E_TEST === "true" ? 100 : 20;
    if (await isRateLimited(`api:boarding.start:ip:${ip}`, limit, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const uuid = await getSessionUuid();
    if (!uuid) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    if (await isRateLimited(`api:boarding.start:uuid:${uuid}`, limit, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    let body: { domain?: unknown; did?: unknown; confirm?: unknown; appOrigin?: unknown };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const rawDomain = typeof body.domain === "string" ? body.domain.toLowerCase().trim() : "";
    const rawDid = typeof body.did === "string" ? body.did.trim() : "";
    const requestedAppOrigin = typeof body.appOrigin === "string"
      ? normalizeAppOrigin(body.appOrigin)
      : null;
    if (
      !domainSchema.safeParse(rawDomain).success
      || !didSchema.safeParse(rawDid).success
      || !requestedAppOrigin
    ) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const associations = await getAssociations(uuid, true);
    const association = associations.find((a) => a.did === rawDid);
    if (!association) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const verified = await getVerifiedDomainFromDb(rawDomain, true);
    if (!verified) {
      return NextResponse.json({ error: "domain_not_verified" }, { status: 404 });
    }

    if (!verified.boardingUrl) {
      return NextResponse.json({ error: "boarding_not_configured" }, { status: 400 });
    }

    const target = parseBoardingTarget(verified.boardingUrl, rawDomain, verified.method || "oauth");
    if (!target) {
      return NextResponse.json({ error: "invalid_boarding_url" }, { status: 400 });
    }
    if (requestedAppOrigin !== target.origin) {
      return NextResponse.json({ error: "app_origin_mismatch" }, { status: 409 });
    }

    const alreadyConfirmed = await isAppAccessConfirmed(uuid, target.origin);
    if (!alreadyConfirmed && body.confirm !== true) {
      return NextResponse.json(
        { error: "confirmation_required", appOrigin: target.origin },
        { status: 403 },
      );
    }
    if (!alreadyConfirmed) {
      await confirmAppAccess(uuid, target.origin);
    }

    const boardingToken = await createBoardingToken(
      uuid,
      association.did,
      association.handle,
      association.pdsUrl,
      target.href,
      verified.domain || rawDomain,
    );
    if (!boardingToken) {
      return NextResponse.json({ error: "boarding_registration_changed" }, { status: 409 });
    }
    target.searchParams.set("iss", getPublicRequestOrigin(request));
    target.searchParams.set("login_hint", association.handle);
    target.searchParams.set("boarding_token", boardingToken);
    return NextResponse.json(
      { redirectUrl: target.href },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      },
    );
  } catch (error) {
    console.error("[api/boarding/start] Error:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
