"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SITE_CONFIG } from "@/lib/config";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  nextPath?: string;
}

export function AuthModal({
  open,
  onClose,
  title = "Sign in to continue",
  description = `Sign in with Google to save favorites, leave comments, or send feedback to ${SITE_CONFIG.studioName}. Only your name is shown on comments — never your email.`,
  nextPath,
}: AuthModalProps) {
  useEffect(() => {
    if (!open) return;
    const releaseScrollLock = acquireBackgroundScrollLock(Symbol("auth-modal"));
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      releaseScrollLock();
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 text-center shadow-soft sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          {SITE_CONFIG.studioName}
        </p>
        <h2
          id="auth-modal-title"
          className="mt-2 font-display text-2xl font-semibold text-foreground"
        >
          {title}
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>

        <div className="mt-6 space-y-3">
          <GoogleSignInButton nextPath={nextPath} />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-full items-center justify-center rounded-full text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            Maybe later
          </button>
        </div>

        <p className="mt-4 text-xs text-muted-foreground">
          Google sign-in only — no password required.
        </p>
      </div>
    </div>
  );
}
