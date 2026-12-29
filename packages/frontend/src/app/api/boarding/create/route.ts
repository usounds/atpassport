import { NextResponse } from "next/server";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { didSchema, domainSchema } from "@/lib/schemas";
import { getPublicRequestOrigin, normalizeClientOrigin } from "@/lib/fedcm";
import { createBoardingTicket } from "@/lib/boarding";
import { isHostnameAllowedForVerifiedDomain, type BoardingMode } from "@/lib/oauth-client-metadata-fetch";

export const dynamic = "force-dynamic";

function parseBoardingTarget(
  boardingUrl: string,
  verifiedDomain: string,
  method: "oauth" | "file",
): { normalizedUrl: string; targetOrigin: string } | null {
  try {
    const parsed = new URL(boardingUrl);
    if (parsed.username || parsed.password || parsed.hash) {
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
    if (!isLoopback && !isHostnameAllowedForVerifiedDomain(parsed.hostname, verifiedDomain, method)) {
      return null;
    }
    return {
      normalizedUrl: parsed.href,
      targetOrigin: parsed.origin,
    };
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

    const ip = getClientIp(request.headers);
    if (await isRateLimited(`api:boarding.create:ip:${ip}`, 20, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const uuid = await getSessionUuid();
    if (!uuid) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    if (await isRateLimited(`api:boarding.create:uuid:${uuid}`, 20, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    let body: { domain?: unknown; did?: unknown };
    try {
      body = (await request.json()) as { domain?: unknown; did?: unknown };
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const rawDomain = typeof body.domain === "string" ? body.domain.toLowerCase().trim() : "";
    const rawDid = typeof body.did === "string" ? body.did.trim() : "";
    if (!domainSchema.safeParse(rawDomain).success || !didSchema.safeParse(rawDid).success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const associations = await getAssociations(uuid);
    const association = associations.find((a) => a.did === rawDid);
    if (!association) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const verified = await getVerifiedDomainFromDb(rawDomain);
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

    const mode: BoardingMode = verified.boardingMode === "post" ? "post" : "postmessage";
    const { ticket, expiresAt } = await createBoardingTicket({
      sessionUuid: uuid,
      did: association.did,
      username: association.handle,
      targetDomain: rawDomain,
      targetOrigin: target.targetOrigin,
      boardingUrl: target.normalizedUrl,
      mode,
    });

    return NextResponse.json(
      {
        ticket,
        boardingUrl: target.normalizedUrl,
        targetOrigin: target.targetOrigin,
        mode,
        expiresAt,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      },
    );
  } catch (error) {
    console.error("[api/boarding/create] Error:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
