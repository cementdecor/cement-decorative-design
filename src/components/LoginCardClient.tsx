"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SignOutButton } from "@/components/SignOutButton";
import { useViewer } from "@/components/ViewerProvider";
import { SITE_CONFIG } from "@/lib/config";
import { getSafeNextPath } from "@/lib/supabase/auth";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  missing_code:
    "The sign-in callback was missing a verification code. Please try again.",
  auth_failed: "We couldn't complete Google sign-in. Please try again.",
  forbidden: "This account does not have admin access.",
};

export function LoginCardClient() {
  const searchParams = useSearchParams();
  const { user, authLoaded } = useViewer();

  const safeNext = getSafeNextPath(searchParams.get("next"), "/");
  const errorParam = searchParams.get("error");
  const errorMessage = errorParam ? (ERROR_MESSAGES[errorParam] ?? null) : null;

  const isSignedIn = authLoaded && Boolean(user);

  return (
    <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-soft sm:p-8">
      <h1 className="font-display text-2xl font-semibold text-foreground">
        {isSignedIn ? "Your account" : "Sign in"}
      </h1>

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          {errorMessage}
        </p>
      )}

      {!authLoaded ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Checking sign-in status">
          <div className="mx-auto h-4 w-48 animate-pulse rounded bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-full bg-muted" />
        </div>
      ) : user ? (
        <>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
            Signed in as{" "}
            <span className="font-semibold text-foreground">
              {user.displayName}
            </span>
            {user.isAdmin ? " (Admin)" : ""}.
          </p>

          <div className="mt-6 space-y-3">
            {user.isAdmin && (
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
  );
}
