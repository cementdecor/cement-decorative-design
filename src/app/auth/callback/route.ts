import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/lib/config";
import { getSafeNextPath } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";

function getRedirectOrigin(request: NextRequest): string {
  const url = request.nextUrl;
  if (process.env.NODE_ENV === "development") {
    return url.origin;
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    try {
      const configuredHost = new URL(SITE_CONFIG.siteUrl).host;
      if (forwardedHost === configuredHost || forwardedHost === url.host) {
        const proto =
          request.headers.get("x-forwarded-proto") === "http" ? "http" : "https";
        return `${proto}://${forwardedHost}`;
      }
    } catch {
      // Fallback to request origin when SITE_URL is unparseable.
    }
  }

  return url.origin;
}

function redirectWithNoStore(url: URL | string) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const origin = getRedirectOrigin(request);
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const safeNext = getSafeNextPath(searchParams.get("next"), "/");

  if (oauthError) {
    return redirectWithNoStore(`${origin}/login?error=oauth_cancelled`);
  }

  if (!code) {
    return redirectWithNoStore(`${origin}/login?error=missing_code`);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return redirectWithNoStore(`${origin}/login?error=auth_failed`);
  }

  const pendingCookies = new Map<
    string,
    { name: string; value: string; options?: CookieOptions }
  >();

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          pendingCookies.set(name, { name, value, options });
        });
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    const failedResponse = redirectWithNoStore(`${origin}/login?error=auth_failed`);
    pendingCookies.forEach(({ name, value, options }) => {
      failedResponse.cookies.set(name, value, options);
    });
    return failedResponse;
  }

  const successResponse = redirectWithNoStore(`${origin}${safeNext}`);
  pendingCookies.forEach(({ name, value, options }) => {
    successResponse.cookies.set(name, value, options);
  });
  successResponse.cookies.set("cdd_auth_notice", "signed_in", {
    path: "/",
    maxAge: 60,
    sameSite: "lax",
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
  });

  return successResponse;
}
