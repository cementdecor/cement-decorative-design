import type { Metadata } from "next";
import Link from "next/link";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SignOutButton } from "@/components/SignOutButton";
import { SITE_CONFIG } from "@/lib/config";
import { getSafeNextPath, getSanitizedDisplayName } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
  robots: {
    index: false,
    follow: false,
  },
};

const ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  missing_code: "The sign-in callback was missing a verification code. Please try again.",
  auth_failed: "We couldn't complete Google sign-in. Please try again.",
  forbidden: "This account does not have admin access.",
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const safeNext = getSafeNextPath(params.next, "/");
  const errorMessage = params.error ? ERROR_MESSAGES[params.error] ?? null : null;

  let displayName: string | null = null;
  let isAdmin = false;

  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, role")
        .eq("id", user.id)
        .maybeSingle();

      displayName = getSanitizedDisplayName(
        profile?.display_name ?? user.user_metadata?.full_name
      );
      isAdmin = profile?.role === "admin";
    }
  }

  return (
    <main className="mx-auto flex max-w-md items-center justify-center px-4 py-16 sm:py-24">
      <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-soft sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-foreground">
          {displayName ? "Your account" : "Sign in"}
        </h1>

        {errorMessage && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
          >
            {errorMessage}
          </p>
        )}

        {displayName ? (
          <>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              Signed in as{" "}
              <span className="font-semibold text-foreground">{displayName}</span>
              {isAdmin ? " (Admin)" : ""}.
            </p>

            <div className="mt-6 space-y-3">
              {isAdmin && (
                <Link
                  href="/admin"
                  className="inline-flex h-11 w-full items-center justify-center rounded-full border border-input bg-background px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
                >
                  Open admin dashboard
                </Link>
              )}
              <Link
                href={safeNext}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
              >
                Back to designs
              </Link>
              <SignOutButton />
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Sign in with Google to save favorites, leave comments, or send feedback
              to {SITE_CONFIG.studioName}. Only your name is shown on comments —
              never your email.
            </p>

            <div className="mt-6 space-y-3">
              <GoogleSignInButton nextPath={safeNext} />
              <Link
                href="/"
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
              >
                Back to designs
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
