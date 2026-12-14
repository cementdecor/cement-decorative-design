import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";
import { DEFAULT_OG_IMAGE, buildLocalBusinessJsonLd } from "@/lib/seo";

const contactDescription = `Reach ${SITE_CONFIG.studioName} on WhatsApp, phone, or email for site visits, estimates, and custom decorative cement design work.`;

export const metadata: Metadata = {
  title: "Contact",
  description: contactDescription,
  alternates: {
    canonical: "/contact",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_CONFIG.studioName,
    title: `Contact — ${SITE_CONFIG.studioName}`,
    description: contactDescription,
    url: "/contact",
    images: [DEFAULT_OG_IMAGE],
  },
};

export default function ContactPage() {
  const waUrl = getWhatsAppUrl();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-16">
      <JsonLd data={buildLocalBusinessJsonLd()} />
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to gallery
      </Link>

      <div className="mt-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Direct consultation
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-foreground sm:text-5xl">
          Let&apos;s talk about your space
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Send a photo of the ceiling, pillar, wall, or house elevation along with the design you
          liked. WhatsApp is the quickest way to reach {SITE_CONFIG.artisan.name} for estimates and
          site visits.
        </p>
      </div>

      {/* Primary Contact Actions */}
      <div className="mt-8 flex flex-wrap gap-3">
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-whatsapp px-5 text-sm font-medium text-whatsapp-foreground shadow-xs transition hover:brightness-95"
        >
          <MessageCircle className="size-4" />
          <span>WhatsApp · {SITE_CONFIG.contact.phoneDisplay}</span>
        </a>

        <a
          href={SITE_CONFIG.contact.phoneHref}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
        >
          <Phone className="size-4" />
          <span>Call · {SITE_CONFIG.contact.phoneDisplay}</span>
        </a>

        <a
          href={`mailto:${SITE_CONFIG.contact.email}`}
          className="inline-flex h-11 max-w-full items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
        >
          <Mail className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{SITE_CONFIG.contact.email}</span>
        </a>

        {SITE_CONFIG.contact.instagramUrl && (
          <a
            href={SITE_CONFIG.contact.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Instagram
          </a>
        )}

        {SITE_CONFIG.contact.facebookUrl && (
          <a
            href={SITE_CONFIG.contact.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Facebook
          </a>
        )}
      </div>

      {/* Studio Details Grid */}
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-6 shadow-2xs sm:col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Phone className="size-4 text-muted-foreground" />
            <span>Phone &amp; WhatsApp</span>
          </div>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">WhatsApp</dt>
              <dd className="mt-0.5">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground underline underline-offset-4 transition hover:text-muted-foreground"
                >
                  {SITE_CONFIG.contact.phoneDisplay}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Direct call</dt>
              <dd className="mt-0.5">
                <a
                  href={SITE_CONFIG.contact.phoneHref}
                  className="font-medium text-foreground underline underline-offset-4 transition hover:text-muted-foreground"
                >
                  {SITE_CONFIG.contact.phoneDisplay}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="mt-0.5">
                <a
                  href={`mailto:${SITE_CONFIG.contact.email}`}
                  className="break-words font-medium text-foreground underline underline-offset-4 transition hover:text-muted-foreground"
                >
                  {SITE_CONFIG.contact.email}
                </a>
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <MapPin className="size-4 text-muted-foreground" />
            <span>Address</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {SITE_CONFIG.contact.address}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Award className="size-4 text-muted-foreground" />
            <span>Craftsmanship</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {SITE_CONFIG.artisan.name} · {SITE_CONFIG.artisan.experienceYears} of on-site
            decorative cement work for ceilings, pillars, wall reliefs, murals, and elevations.
          </p>
        </div>
      </div>

      {/* Helpful Inquiry Guide */}
      <section className="mt-8 rounded-xl border border-border bg-card p-6 shadow-2xs">
        <h2 className="font-display text-lg font-semibold text-foreground">
          What to share for a faster estimate
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>A link or screenshot of the design you liked from the gallery.</li>
          <li>A clear photo of your existing ceiling, wall, pillar, or building elevation.</li>
          <li>Approximate dimensions (width &times; height) and your project city or locality.</li>
        </ul>
      </section>
    </main>
  );
}
