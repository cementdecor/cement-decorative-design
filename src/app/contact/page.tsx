import type { Metadata } from "next";
import { Award, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";

export const metadata: Metadata = {
  title: "Contact",
};

export default function ContactPage() {
  const waUrl = getWhatsAppUrl();

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="font-display text-3xl font-semibold text-foreground sm:text-5xl">
        Let&apos;s talk about your space
      </h1>
      <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
        Send a photo of the wall, ceiling or house front and the design you liked. WhatsApp is the
        quickest way to reach {SITE_CONFIG.artisan.name}.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-whatsapp px-5 text-sm font-medium text-whatsapp-foreground shadow-xs transition hover:brightness-95"
        >
          <MessageCircle className="size-4" />
          WhatsApp · {SITE_CONFIG.contact.phoneDisplay}
        </a>

        <a
          href={SITE_CONFIG.contact.phoneHref}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
        >
          <Phone className="size-4" />
          Call · {SITE_CONFIG.contact.phoneDisplay}
        </a>

        <a
          href={`mailto:${SITE_CONFIG.contact.email}`}
          className="inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
        >
          <Mail className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{SITE_CONFIG.contact.email}</span>
        </a>

        {SITE_CONFIG.contact.instagramUrl && (
          <a
            href={SITE_CONFIG.contact.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Instagram
          </a>
        )}

        {SITE_CONFIG.contact.facebookUrl && (
          <a
            href={SITE_CONFIG.contact.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Facebook
          </a>
        )}
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <MapPin className="size-4 text-muted-foreground" />
            Location
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {SITE_CONFIG.contact.address}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Award className="size-4 text-muted-foreground" />
            Craftsmanship
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {SITE_CONFIG.artisan.name} · {SITE_CONFIG.artisan.experienceYears} of on-site cement
            ornamentation
          </p>
        </div>
      </div>
    </main>
  );
}
