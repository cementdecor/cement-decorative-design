"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, Award, Home, MapPin, MessageCircle, User, X } from "lucide-react";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";

interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
}

export function AboutDialog({ open, onClose }: AboutDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasPortrait = SITE_CONFIG.artisan.portraitUrl !== "[PLACEHOLDER]";
  const waUrl = getWhatsAppUrl();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-studio-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border bg-background/70 px-6 py-5 sm:px-8">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              About the studio
            </p>
            <h2
              id="about-studio-title"
              className="mt-1 font-display text-2xl font-semibold text-foreground sm:text-[1.75rem]"
            >
              {SITE_CONFIG.studioName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close about studio"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid gap-7 p-6 sm:grid-cols-[190px_1fr] sm:p-8">
          {/* Artisan Card */}
          <div className="flex flex-col items-center text-center sm:items-stretch sm:text-left">
            {hasPortrait ? (
              <img
                src={SITE_CONFIG.artisan.portraitUrl}
                alt={`Lead artisan ${SITE_CONFIG.artisan.name}`}
                width={380}
                height={475}
                className="aspect-[4/5] w-44 rounded-xl object-cover shadow-soft sm:w-full"
              />
            ) : (
              <div
                aria-label="Artisan portrait placeholder"
                className="flex aspect-[4/5] w-44 flex-col items-center justify-center rounded-xl border border-dashed border-muted-foreground/40 bg-secondary/45 p-4 text-center text-muted-foreground sm:w-full"
              >
                <User className="size-10 stroke-[1.4]" />
                <span className="mt-2.5 text-xs font-medium">Artisan Portrait</span>
                <span className="mt-0.5 text-[11px] opacity-80">[PLACEHOLDER]</span>
              </div>
            )}

            <div className="mt-4 space-y-2">
              <div>
                <p className="font-display text-lg font-semibold text-foreground">
                  {SITE_CONFIG.artisan.name}
                </p>
                <p className="text-xs text-muted-foreground">Lead Decorative Artisan</p>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                <Award className="size-3.5" />
                <span>{SITE_CONFIG.artisan.experienceYears} experience</span>
              </div>

              <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground sm:justify-start">
                <MapPin className="size-3.5 shrink-0" />
                <span>{SITE_CONFIG.contact.address}</span>
              </p>
            </div>
          </div>

          {/* Story & Specialties */}
          <div className="min-w-0">
            <div className="space-y-3.5 text-sm leading-relaxed text-muted-foreground">
              {SITE_CONFIG.artisan.bioParagraphs.map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-6 border-t border-border pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-foreground">
                Specialties
              </h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {SITE_CONFIG.defaultCategories.map((cat) => (
                  <Link
                    key={cat.slug}
                    href={`/category/${cat.slug}`}
                    onClick={onClose}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-accent"
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/60 px-6 py-4 sm:px-8">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
            >
              <ArrowLeft className="size-3.5" />
              Back
            </button>
            <Link
              href="/"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-2xs transition hover:bg-primary/90"
            >
              <Home className="size-3.5" />
              Home
            </Link>
          </div>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-whatsapp px-4 text-sm font-medium text-whatsapp-foreground shadow-2xs transition hover:brightness-95"
          >
            <MessageCircle className="size-3.5" />
            WhatsApp {SITE_CONFIG.artisan.name}
          </a>
        </div>
      </div>
    </div>
  );
}
