import { NextResponse } from "next/server";
import { getExternalAppInfoSources } from '@/lib/app-info-source';
import { domainSchema } from "@/lib/schemas";
import { getVerifiedDomainFromDb } from "@/lib/security";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";
import { lookupAppInfoBySources } from "@/lib/atstore";
import { fetchAndValidateOAuthClientMetadata } from "@/lib/oauth-client-metadata-fetch";
import { cacheAtStoreCategories } from '@/lib/atstore-category-cache';

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request.headers);
    if (await isRateLimited(`api:atstore-lookup:ip:${ip}`, 10, 60000)) {
      return NextResponse.json({ success: false, error: "rate_limited" }, { status: 429 });
    }

    let body: { domain?: unknown };
    try {
      body = (await request.json()) as { domain?: unknown };
    } catch {
      return NextResponse.json({ success: false, error: "invalid_request" }, { status: 400 });
    }

    const rawDomain = typeof body.domain === "string" ? body.domain.toLowerCase().trim() : "";
    const parsedDomain = domainSchema.safeParse(rawDomain);
    if (!parsedDomain.success) {
      return NextResponse.json({ success: false, error: "invalid_request" }, { status: 400 });
    }

    const existing = await getVerifiedDomainFromDb(rawDomain);
    const sources = existing ? getExternalAppInfoSources(existing) : [];
    if (!existing || sources.length === 0) {
      return NextResponse.json({ success: false, error: "not_found" }, { status: 404 });
    }

    if (await isRateLimited(`api:atstore-lookup:domain:${rawDomain}`, 5, 60000)) {
      return NextResponse.json({ success: false, error: "rate_limited" }, { status: 429 });
    }

    const result = await lookupAppInfoBySources(sources, rawDomain, existing.method || "oauth");
    await cacheAtStoreCategories(existing, result).catch(() => undefined);
    const metadata = result.data?.oauthClientId
      ? await fetchAndValidateOAuthClientMetadata(result.data.oauthClientId, rawDomain, existing.method || "oauth")
      : null;
    return NextResponse.json({
      success: true,
      found: result.found,
      data: result.data,
      oauthMetadata: metadata?.ok ? metadata.metadata : null,
      ...(metadata && !metadata.ok ? { oauthMetadataError: metadata.error } : {}),
    });
  } catch (error) {
    console.error("[api/developers/atstore-lookup] Error:", error);
    return NextResponse.json({ success: false, error: "internal_error" }, { status: 500 });
  }
}
