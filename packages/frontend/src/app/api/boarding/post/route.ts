import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUuid } from "@/lib/session";
import { getAssociations } from "@/lib/models";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { didSchema, domainSchema } from "@/lib/schemas";
import { getPublicRequestOrigin, normalizeClientOrigin } from "@/lib/fedcm";
import { createBoardingTicket } from "@/lib/boarding";
import { isHostnameAllowedForVerifiedDomain } from "@/lib/oauth-client-metadata-fetch";

export const dynamic = "force-dynamic";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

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
    const expectedOrigin = getPublicRequestOrigin(request);
    if (!originHeader || normalizeClientOrigin(originHeader) !== expectedOrigin) {
      return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    }

    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin") {
      return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    }

    const ip = getClientIp(request.headers);
    if (await isRateLimited(`api:boarding.post:ip:${ip}`, 20, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const uuid = await getSessionUuid();
    if (!uuid) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    if (await isRateLimited(`api:boarding.post:uuid:${uuid}`, 20, 60000)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const rawDomain = typeof formData.get("domain") === "string"
      ? String(formData.get("domain")).toLowerCase().trim()
      : "";
    const rawDid = typeof formData.get("did") === "string"
      ? String(formData.get("did")).trim()
      : "";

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

    if (!verified.boardingUrl || verified.boardingMode !== "post") {
      return NextResponse.json({ error: "boarding_not_configured" }, { status: 400 });
    }

    const target = parseBoardingTarget(verified.boardingUrl, rawDomain, verified.method || "oauth");
    if (!target) {
      return NextResponse.json({ error: "invalid_boarding_url" }, { status: 400 });
    }

    const { ticket } = await createBoardingTicket({
      sessionUuid: uuid,
      did: association.did,
      username: association.handle,
      targetDomain: rawDomain,
      targetOrigin: target.targetOrigin,
      boardingUrl: target.normalizedUrl,
      mode: "post",
    });

    const nonce = crypto.randomBytes(16).toString("base64");
    const escapedAction = escapeHtml(target.normalizedUrl);
    const escapedTicket = escapeHtml(ticket);
    const escapedDomain = escapeHtml(rawDomain);

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Continuing to ${escapedDomain}</title>
  <style nonce="${nonce}">
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; min-height: 100vh; align-items: center; justify-content: center; margin: 0; color: #1f2937; background: #f8fafc; }
    main { text-align: center; padding: 24px; }
    button { margin-top: 12px; padding: 8px 16px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <p>Continuing to ${escapedDomain}...</p>
    <form id="boarding-form" method="POST" action="${escapedAction}">
      <input type="hidden" name="atpticket" value="${escapedTicket}" />
      <button type="submit">Continue to ${escapedDomain}</button>
    </form>
  </main>
  <script nonce="${nonce}">document.getElementById('boarding-form')?.submit();</script>
</body>
</html>`;

    const csp = [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      `style-src 'nonce-${nonce}'`,
      `form-action ${target.targetOrigin}`,
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "object-src 'none'",
    ].join("; ");

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0, must-revalidate",
        Pragma: "no-cache",
        Vary: "Cookie",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Security-Policy": csp,
      },
    });
  } catch (error) {
    console.error("[api/boarding/post] Error:", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
