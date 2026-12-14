import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SITE_CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: `Terms of use for browsing ${SITE_CONFIG.studioName}, sharing designs, and requesting consultations.`,
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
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
          Terms &amp; Conditions
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          By using {SITE_CONFIG.studioName}, you agree to the terms below covering gallery browsing,
          project inquiries, and optional account interactions.
        </p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              1. Design showcase &amp; craftsmanship variations
            </h2>
            <p className="mt-2">
              All ceiling, pillar, wall, mural, elevation, and Before &amp; After photographs are
              presented for visual inspiration and consultation. Because decorative cement work is
              crafted by hand on site, final proportions, surface finish, and curing timelines depend
              on your structure, dimensions, and site conditions.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              2. Inquiries &amp; project estimates
            </h2>
            <p className="mt-2">
              Browsing the gallery or contacting the studio via WhatsApp, phone, or email does not
              create a binding contract or fixed quotation. Pricing, schedules, material scope, and
              work terms are agreed separately after direct consultation or site inspection.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              3. Acceptable use &amp; comments
            </h2>
            <p className="mt-2">
              When signed in with Google, you agree to keep comments and feedback respectful,
              truthful, and free of spam, harassment, or unlawful content, and not to disrupt or
              attempt unauthorized access to the website or its backend services. Studio
              administrators reserve the right to remove inappropriate comments or feedback.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              4. Intellectual property
            </h2>
            <p className="mt-2">
              Studio photographs, branding, and site content remain the property of{" "}
              {SITE_CONFIG.studioName} or their respective rights holders. You may share design links
              for personal home or commercial project planning, but you may not republish or resell
              studio imagery as your own portfolio.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-foreground">
              5. Disclaimer &amp; contact
            </h2>
            <p className="mt-2">
              This website is provided on an &ldquo;as is&rdquo; basis for showcasing studio craft
              and enabling customer inquiries. For questions about these terms, contact{" "}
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
            href="/privacy"
            className="inline-flex h-9 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Privacy Policy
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
