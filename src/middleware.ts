import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { verifyAdminAccess } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";

const SESSION_ROUTE_PREFIXES = [
  "/admin",
  "/api/admin",
  "/favorites",
  "/login",
  "/auth/callback",
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function requiresSessionMiddleware(pathname: string): boolean {
  return SESSION_ROUTE_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix)
  );
}

function copyRefreshedCookies(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Fast reject unauthenticated /admin or /api/admin requests before initializing Supabase client.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  if (!hasAuthCookie) {
    if (pathname.startsWith("/api/admin")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Skip all auth/session checks on public read-only routes (/, /category/*, /design/*, /contact, etc.).
  if (!requiresSessionMiddleware(pathname)) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const isAdminApi = matchesPrefix(pathname, "/api/admin");
  const isAdminPage = matchesPrefix(pathname, "/admin");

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
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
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

  // Refresh session claims only on /favorites, /login, and /auth/callback.
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    "/api/admin",
    "/api/admin/:path*",
  ],
};
