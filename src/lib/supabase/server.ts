import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cache } from "react";
import { verifyAdminAccess } from "./auth";
import type { Database } from "./database.types";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignored when called from a Server Component; middleware handles session refresh.
          }
        },
      },
    }
  );
}

/**
 * Verifies an admin session for Route Handlers, returning either the userId or a 401/403/500 JSON response.
 */
export async function requireAdminRoute(): Promise<
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse }
> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication service is not configured." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  const supabase = await createClient();
  const auth = await verifyAdminAccess(supabase);
  if (!auth.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: auth.error },
        { status: auth.status, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  return { ok: true, userId: auth.userId };
}

/**
 * Deduplicated per-request admin guard for Server Component layouts and pages.
 */
export const getAdminPageContext = cache(async () => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { ok: false as const, status: 401 as const };
  }

  const supabase = await createClient();
  const auth = await verifyAdminAccess(supabase);
  if (!auth.ok) {
    return { ok: false as const, status: auth.status };
  }

  return { ok: true as const, supabase, userId: auth.userId };
});
