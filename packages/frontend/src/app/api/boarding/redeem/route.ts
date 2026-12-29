import { NextResponse } from "next/server";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { isRegisteredFedCmClient, normalizeClientOrigin } from "@/lib/fedcm";
import { redeemBoardingTicket } from "@/lib/boarding";

export const dynamic = "force-dynamic";

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: Request) {
  const originHeader = request.headers.get("origin");
  const normalizedOrigin = normalizeClientOrigin(originHeader);
  if (!normalizedOrigin || !(await isRegisteredFedCmClient(normalizedOrigin))) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }

  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(normalizedOrigin),
  });
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request.headers);
    if (await isRateLimited(`api:boarding.redeem:ip:${ip}`, 30, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    let body: { ticket?: unknown; origin?: unknown };
    try {
      body = (await request.json()) as { ticket?: unknown; origin?: unknown };
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const ticket = typeof body.ticket === "string" ? body.ticket.trim() : "";
    const originHeader = request.headers.get("origin");
    const isBrowserRequest = originHeader !== null;

    const rawOrigin = isBrowserRequest
      ? originHeader
      : typeof body.origin === "string"
        ? body.origin.trim()
        : null;

    const targetOrigin = normalizeClientOrigin(rawOrigin);
    if (!targetOrigin || !(await isRegisteredFedCmClient(targetOrigin))) {
      return NextResponse.json(
        { error: "invalid_origin" },
        { status: 403, headers: { Vary: "Origin" } },
      );
    }

    // For browser requests, Origin header is authoritative; reject mismatched body.origin.
    if (isBrowserRequest && body.origin !== undefined && body.origin !== null && body.origin !== "") {
      const bodyOrigin = typeof body.origin === "string" ? normalizeClientOrigin(body.origin.trim()) : null;
      if (!bodyOrigin || bodyOrigin !== targetOrigin) {
        return NextResponse.json(
          { error: "invalid_origin" },
          { status: 403, headers: { Vary: "Origin" } },
        );
      }
    }

    const responseHeaders: Record<string, string> = isBrowserRequest
      ? corsHeaders(targetOrigin)
      : {
          "Cache-Control": "private, no-store, max-age=0",
          Vary: "Origin",
        };

    const redeemed = await redeemBoardingTicket(ticket, targetOrigin);
    if (!redeemed) {
      return NextResponse.json(
        { error: "invalid_ticket" },
        { status: 400, headers: responseHeaders },
      );
    }

    return NextResponse.json(
      {
        username: redeemed.username,
        did: redeemed.did,
      },
      { headers: responseHeaders },
    );
  } catch (error) {
    console.error("[api/boarding/redeem] Error:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
