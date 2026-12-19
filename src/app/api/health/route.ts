import { NextResponse } from "next/server";
import { pingDatabaseRest } from "@/lib/supabase/postgrest";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export async function GET() {
  const result = await pingDatabaseRest();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, status: "unhealthy", error: result.message },
      { status: result.status === 500 ? 503 : result.status, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      status: "healthy",
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
