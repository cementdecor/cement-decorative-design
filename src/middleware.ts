import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { verifyAdminAccess } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";

function copyRefreshedCookies(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { pathname, search } = request.nextUrl;
  const isAdminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (isAdminApi) {
      return NextResponse.json(
        { error: "Authentication service is not configured." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (isAdminPage) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  if (isAdminApi || isAdminPage) {
    const auth = await verifyAdminAccess(supabase);
    if (!auth.ok) {
      if (isAdminApi) {
        const denied = NextResponse.json(
          { error: auth.error },
          { status: auth.status, headers: { "Cache-Control": "no-store" } }
        );
        copyRefreshedCookies(supabaseResponse, denied);
        return denied;
      }

      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/login";
      redirectUrl.search = "";
      if (auth.status === 401) {
        redirectUrl.searchParams.set("next", `${pathname}${search}`);
      } else {
        redirectUrl.searchParams.set("error", "forbidden");
      }

      const redirectResponse = NextResponse.redirect(redirectUrl);
      redirectResponse.headers.set("Cache-Control", "no-store");
      copyRefreshedCookies(supabaseResponse, redirectResponse);
      return redirectResponse;
    }

    supabaseResponse.headers.set("Cache-Control", "no-store");
    return supabaseResponse;
  }

  // Refresh expired sessions via cookies without hitting Auth server when anonymous.
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|css|js|map)$).*)",
  ],
};
