import { NextResponse } from "next/server";
import { getFedCmSessionUuid, getSessionUuid } from "@/lib/session";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
};

export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return NextResponse.json(
      { error: "invalid_request" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  // A valid FedCM cookie can still belong to a previous web session.
  const [web, fedcm] = await Promise.all([getSessionUuid(), getFedCmSessionUuid()]);
  return NextResponse.json(
    { ready: Boolean(fedcm && (!web || web === fedcm)) },
    { headers: NO_STORE_HEADERS },
  );
}
