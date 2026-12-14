"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSafeNextPath } from "@/lib/supabase/auth";

interface GoogleSignInButtonProps {
  nextPath?: string;
  label?: string;
}

export function GoogleSignInButton({
  nextPath,
  label = "Continue with Google",
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function clearStuckTimer() {
      if (stuckTimerRef.current !== null) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }
    }

    function onPageShow() {
      clearStuckTimer();
      setLoading(false);
    }

    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", clearStuckTimer);
    return () => {
      clearStuckTimer();
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", clearStuckTimer);
    };
  }, []);

  async function handleGoogleSignIn() {
    setError(null);

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      setError("Authentication is not configured yet.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const rawNext =
        nextPath ?? `${window.location.pathname}${window.location.search}`;
      const safeNext = getSafeNextPath(rawNext, "/");
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (safeNext !== "/") {
        callbackUrl.searchParams.set("next", safeNext);
      }

      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
        },
      });

      if (oauthError) {
        setError(oauthError.message || "Could not start Google sign-in.");
        setLoading(false);
        return;
      }

      if (!data?.url) {
        setError("Could not start Google sign-in. Please try again.");
        setLoading(false);
        return;
      }

      stuckTimerRef.current = setTimeout(() => {
        stuckTimerRef.current = null;
        setLoading(false);
        setError(
          "Redirect to Google was blocked or timed out. Try opening this login page directly in Chrome, Brave, or Microsoft Edge."
        );
      }, 6000);
    } catch {
      setError("Could not connect to Google sign-in. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading}
        className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-65"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-4 shrink-0"
        >
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{loading ? "Redirecting to Google…" : label}</span>
      </button>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
