"use client";

import Link from "next/link";
import { useEffect } from "react";
import {
  ArrowLeft,
  Award,
  Home,
  MapPin,
  MessageCircle,
  Phone,
  User,
} from "lucide-react";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

interface AboutCategoryLink {
  name: string;
  slug: string;
}

interface AboutOverlayProps {
  open: boolean;
  topOffset: number;
  categories?: readonly AboutCategoryLink[];
  onBack: () => void;
  onGoHome: () => void;
}

export function AboutOverlay({
  open,
  topOffset,
  categories = SITE_CONFIG.defaultCategories,
  onBack,
  onGoHome,
}: AboutOverlayProps) {
  useEffect(() => {
    if (!open) return;

    const releaseScrollLock = acquireBackgroundScrollLock(
      Symbol("about-overlay"),
    );

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onBack();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onBack]);

  if (!open) return null;

  const hasPortrait = SITE_CONFIG.artisan.portraitUrl !== "[PLACEHOLDER]";
  const waUrl = getWhatsAppUrl();

  return (
    <div
      id="about-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-studio-title"
      style={{ top: `${topOffset}px` }}
      className="no-scrollbar fixed inset-x-0 bottom-0 z-[35] overflow-y-auto bg-background"
    >
      <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6 sm:py-5">
        {/* Top Navigation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-2xs transition hover:bg-primary/90"
            >
              <Home className="size-3.5" />
              <span>Home</span>
            </button>
          </div>

          <p className="text-xs text-muted-foreground">
            Click the studio logo above anytime to toggle this view
          </p>
        </div>

        {/* Studio Heading */}
        <div className="mt-4 sm:mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            About the studio &amp; artisan
          </p>
          <h1
            id="about-studio-title"
            className="mt-1 font-display text-2xl font-semibold text-foreground sm:text-3xl"
          >
            {SITE_CONFIG.studioName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-[15px]">
            {SITE_CONFIG.tagline}
          </p>
        </div>

        {/* Artisan Profile & Story Card */}
        <div className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-soft sm:mt-5 sm:p-6">
          <div className="grid gap-6 sm:grid-cols-[200px_1fr] sm:items-start">
            {/* Artisan Card */}
            <div className="flex flex-col items-center text-center sm:items-stretch sm:text-left">
              {hasPortrait ? (
                <img
                  src={SITE_CONFIG.artisan.portraitUrl}
                  alt={`Lead artisan ${SITE_CONFIG.artisan.name}`}
                  width={420}
                  height={525}
                  className="aspect-[4/5] w-44 rounded-xl object-cover shadow-soft sm:w-full"
                />
              ) : (
                <div
                  aria-label="Artisan portrait placeholder"
                  className="flex aspect-[4/5] w-44 flex-col items-center justify-center rounded-xl border border-dashed border-muted-foreground/40 bg-secondary/45 p-4 text-center text-muted-foreground sm:w-full"
                >
                  <User className="size-10 stroke-[1.4]" />
                  <span className="mt-2.5 text-xs font-medium">
                    Artisan Portrait
                  </span>
                  <span className="mt-0.5 text-[11px] opacity-80">
                    [PLACEHOLDER]
                  </span>
                </div>
              )}

              <div className="mt-4 space-y-2.5">
                <div>
                  <p className="font-display text-xl font-semibold text-foreground">
                    {SITE_CONFIG.artisan.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Lead Decorative Artisan
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                  <Award className="size-3.5" />
                  <span>{SITE_CONFIG.artisan.experienceYears} experience</span>
                </div>

                <div className="space-y-1.5 pt-1 text-xs text-muted-foreground">
                  <p className="flex items-start justify-center gap-1.5 sm:justify-start">
                    <MapPin className="mt-0.5 size-3.5 shrink-0" />
                    <span>{SITE_CONFIG.contact.address}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Bio & Specialties */}
            <div className="min-w-0">
              <div className="space-y-3 text-sm leading-relaxed text-muted-foreground sm:text-[14.5px]">
                {SITE_CONFIG.artisan.bioParagraphs.map((paragraph, i) => (
                  <p key={i}>{paragraph}</p>
                ))}
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-foreground">
                  Specialties
                </h2>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <Link
                      key={cat.slug}
                      href={`/category/${cat.slug}`}
                      onClick={onBack}
                      className="rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-accent"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-whatsapp px-5 text-sm font-medium text-whatsapp-foreground shadow-2xs transition hover:brightness-95"
                >
                  <MessageCircle className="size-4" />
                  <span>WhatsApp {SITE_CONFIG.artisan.name}</span>
                </a>

                <a
                  href={SITE_CONFIG.contact.phoneHref}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
                >
                  <Phone className="size-4 text-muted-foreground" />
                  <span>Call</span>
                </a>

                <Link
                  href="/contact"
                  onClick={onBack}
                  className="inline-flex h-10 items-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
                >
                  Contact details
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
