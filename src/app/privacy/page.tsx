import type { Metadata } from "next";
import Link from "next/link";
import { SITE_CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="rounded-xl border border-border bg-card p-6 shadow-2xs sm:p-8">
        <h1 className="font-display text-3xl font-semibold text-foreground">Privacy Policy</h1>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
          {SITE_CONFIG.studioName} respects your privacy. Full policy details covering Google
          Sign-In authentication, saved favorites, comments, and feedback will be finalized in
          Phase 7.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
          For privacy questions, contact{" "}
          <a
            href={`mailto:${SITE_CONFIG.contact.email}`}
            className="break-all font-medium text-foreground underline underline-offset-4 sm:break-normal"
          >
            {SITE_CONFIG.contact.email}
          </a>
          .
        </p>
        <div className="mt-7">
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            ← Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
