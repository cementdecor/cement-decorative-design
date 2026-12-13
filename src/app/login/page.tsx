import type { Metadata } from "next";
import Link from "next/link";
import { SITE_CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function LoginPage() {
  return (
    <main className="mx-auto flex max-w-md items-center justify-center px-4 py-16 sm:py-24">
      <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-soft sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-foreground">Sign in</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Sign in with Google to save favorites, leave comments, or send feedback to{" "}
          {SITE_CONFIG.studioName}. Only your name is shown on comments — never your email.
        </p>

        <div className="mt-6 space-y-3">
          <div className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-input bg-background px-5 text-sm font-medium text-muted-foreground">
            <span className="font-semibold text-foreground">G</span>
            Continue with Google (Phase 3)
          </div>
          <Link
            href="/"
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
          >
            Back to designs
          </Link>
        </div>
      </div>
    </main>
  );
}
