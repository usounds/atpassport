import { NextRequest, NextResponse } from "next/server";
import { getAssociations } from "@/lib/models";
import { getPublicRequestOrigin } from "@/lib/fedcm";
import { getSessionUuid, setFedCmSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";
const SUPPORTED_LOCALES = new Set(["en", "ja", "pt", "de", "fr", "es"]);
const CLOSE_HEAD_AND_BODY = [
  "  <head><meta charset=\"utf-8\"><title>atpassport</title></head>",
  "  <body>",
  "    <script>",
  "      (async () => {",
  "        try { await navigator.login?.setStatus?.('logged-in'); } catch {}",
  "        try { IdentityProvider.close(); } catch { window.close(); }",
  "      })();",
  "    </script>",
  "  </body>",
  "</html>",
].join("\n");
const CLOSE_HTML_BY_LOCALE = new Map<string, string>([
  ["en", ["<!doctype html>", "<html lang=\"en\">", CLOSE_HEAD_AND_BODY].join("\n")],
  ["ja", ["<!doctype html>", "<html lang=\"ja\">", CLOSE_HEAD_AND_BODY].join("\n")],
  ["pt", ["<!doctype html>", "<html lang=\"pt\">", CLOSE_HEAD_AND_BODY].join("\n")],
  ["de", ["<!doctype html>", "<html lang=\"de\">", CLOSE_HEAD_AND_BODY].join("\n")],
  ["fr", ["<!doctype html>", "<html lang=\"fr\">", CLOSE_HEAD_AND_BODY].join("\n")],
  ["es", ["<!doctype html>", "<html lang=\"es\">", CLOSE_HEAD_AND_BODY].join("\n")],
]);
const REDIRECT_PATH_BY_LOCALE = new Map<string, string>([
  ["en", "/en/handles?fedcm=1"],
  ["ja", "/ja/handles?fedcm=1"],
  ["pt", "/pt/handles?fedcm=1"],
  ["de", "/de/handles?fedcm=1"],
  ["fr", "/fr/handles?fedcm=1"],
  ["es", "/es/handles?fedcm=1"],
]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  const safeLocale = SUPPORTED_LOCALES.has(locale) ? locale : "en";
  const uuid = await getSessionUuid();

  const userLocale = request.cookies.get("NEXT_LOCALE")?.value;
  const effectiveLocale = userLocale && SUPPORTED_LOCALES.has(userLocale) ? userLocale : safeLocale;

  if (uuid) {
    await setFedCmSessionCookie(uuid);
  }

  if (request.nextUrl.searchParams.get("close") === "1") {
    const closeHtml = CLOSE_HTML_BY_LOCALE.get(effectiveLocale) ?? CLOSE_HTML_BY_LOCALE.get("en")!;
    return new NextResponse(
      closeHtml,
      {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store, max-age=0",
          "Set-Login": uuid ? "logged-in" : "logged-out",
        },
      },
    );
  }

  const origin = getPublicRequestOrigin(request);
  const redirectPath = REDIRECT_PATH_BY_LOCALE.get(effectiveLocale) ?? "/en/handles?fedcm=1";
  const redirectUrl = new URL(redirectPath, origin);
  const response = NextResponse.redirect(redirectUrl);
  if (uuid && (await getAssociations(uuid)).length > 0) {
    response.headers.set("Set-Login", "logged-in");
  } else {
    response.headers.set("Set-Login", "logged-out");
  }
  return response;
}
