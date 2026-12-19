import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginCardClient } from "@/components/LoginCardClient";

export const metadata: Metadata = {
  title: "Sign in",
  robots: {
    index: false,
    follow: false,
  },
};

function LoginCardFallback() {
  return (
    <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-soft sm:p-8">
      <h1 className="font-display text-2xl font-semibold text-foreground">
        Sign in
      </h1>
      <div className="mt-6 space-y-3" aria-hidden="true">
        <div className="mx-auto h-4 w-48 animate-pulse rounded bg-muted" />
        <div className="h-11 w-full animate-pulse rounded-full bg-muted" />
        <div className="h-11 w-full animate-pulse rounded-full bg-muted" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex max-w-md items-center justify-center px-4 py-16 sm:py-24">
      <Suspense fallback={<LoginCardFallback />}>
        <LoginCardClient />
      </Suspense>
    </main>
  );
}
