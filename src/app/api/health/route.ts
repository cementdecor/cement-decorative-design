import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export async function GET() {
  const supabase = createPublicClient();
  if (!supabase) {
    console.error(
      JSON.stringify({
        route: "/api/health",
        status: "unhealthy",
        reason: "supabase_not_configured",
      })
    );
    return NextResponse.json(
      { ok: false, status: "unhealthy" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { error } = await supabase
      .from("categories")
      .select("id")
      .limit(1);

    if (error) {
      console.error(
        JSON.stringify({
          route: "/api/health",
          status: "unhealthy",
          reason: "supabase_query_failed",
          code: error.code ?? null,
          message: error.message,
        })
      );
      return NextResponse.json(
        { ok: false, status: "unhealthy" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: "healthy",
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        route: "/api/health",
        status: "unhealthy",
        reason: "unexpected_error",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { ok: false, status: "unhealthy" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
