import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SITE_CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${SITE_CONFIG.studioName} handles Google Sign-In, saved favorites, comments, and feedback.`,
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to Home
      </Link>

      <article className="mt-5 rounded-2xl border border-border bg-card p-6 shadow-soft sm:p-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Legal
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-foreground sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {SITE_CONFIG.studioName} respects your privacy and collects only what is needed to run
          the design gallery and optional community features.
        </p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              1. Browsing without an account
            </h2>
            <p className="mt-2">
              You can browse all cement designs, categories, search results, and the Before &amp;
              After showcase without signing in or providing personal information.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              2. Google Sign-In &amp; session cookies
            </h2>
            <p className="mt-2">
              Signing in is optional and uses Google OAuth via Supabase Auth. We do not collect or
              store passwords. Authentication uses essential HTTP cookies to keep you signed in
              securely across requests.
            </p>
            <p className="mt-2">
              From your Google profile, we store your public display name (falling back to{" "}
              <span className="font-medium text-foreground">&ldquo;Guest&rdquo;</span> if
              unavailable). Your email address and phone number are never shown publicly on design
              pages or comment feeds.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              3. Favorites, comments &amp; feedback
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-medium text-foreground">Favorites:</span> Designs you save
                are private to your account and reflected only in aggregate appreciation counts.
              </li>
              <li>
                <span className="font-medium text-foreground">Personalization &amp; popular designs:</span>{" "}
                For signed-in users, your saved favorites and WhatsApp inquiries are stored to
                recommend related designs and calculate popular designs.
              </li>
              <li>
                <span className="font-medium text-foreground">Comments:</span> Comments you post on
                a design appear publicly with your display name and post date. You can delete your
                own comments anytime.
              </li>
              <li>
                <span className="font-medium text-foreground">Feedback:</span> Messages sent via
                the Feedback form are private and readable only by studio administrators.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              4. Infrastructure &amp; external contact links
            </h2>
            <p className="mt-2">
              This site uses Supabase for authentication and database storage, Cloudinary for image
              delivery, and Cloudflare Workers for HTTPS hosting. When you choose to contact us via
              WhatsApp, phone, email, or social media links, your interaction is handled directly by
              those external services under their own privacy policies.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              5. Your choices &amp; data deletion
            </h2>
            <p className="mt-2">
              You can remove saved favorites or delete your comments directly while signed in. To
              request removal of your profile, feedback entries, or account data, email{" "}
              <a
                href={`mailto:${SITE_CONFIG.contact.email}`}
                className="break-all font-medium text-foreground underline underline-offset-4 sm:break-normal"
              >
                {SITE_CONFIG.contact.email}
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-9 flex flex-wrap items-center gap-3 border-t border-border pt-6">
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            &larr; Back to Home
          </Link>
          <Link
            href="/terms"
            className="inline-flex h-9 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-9 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Contact studio
          </Link>
        </div>
      </article>
    </main>
  );
}
