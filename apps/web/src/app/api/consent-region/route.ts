import { NextResponse, type NextRequest } from "next/server";
import { requiresConsentOptIn } from "../../../lib/consent";

export const runtime = "nodejs";

export function GET(request: NextRequest): NextResponse {
  return NextResponse.json(
    {
      success: true,
      data: {
        requiresOptIn: requiresConsentOptIn(request.headers.get("cf-ipcountry")),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
