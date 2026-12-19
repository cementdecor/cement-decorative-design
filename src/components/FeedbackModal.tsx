"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, MessageSquare, X } from "lucide-react";
import { submitFeedbackAction } from "@/app/actions/interactions";
import { MAX_FEEDBACK_LENGTH } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
}

export function FeedbackModal({
  open,
  onClose,
  onRequireAuth,
}: FeedbackModalProps) {
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    const releaseScrollLock = acquireBackgroundScrollLock(
      Symbol("feedback-modal"),
    );
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setError(null);
      setSent(false);
    }
  }, [open]);

  if (!open) return null;

  const trimmedLength = message.trim().length;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (trimmedLength === 0) {
      setError("Please write a brief message before sending.");
      return;
    }

    if (trimmedLength > MAX_FEEDBACK_LENGTH) {
      setError(`Feedback must be ${MAX_FEEDBACK_LENGTH} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitFeedbackAction({ message });
      if (!result.ok) {
        if (result.unauthenticated) {
          onClose();
          onRequireAuth();
          return;
        }
        setError(result.error);
        return;
      }

      setMessage("");
      setSent(true);
    } catch {
      setError("Could not send feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-lg min-w-0 overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-soft sm:min-w-[28rem] sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close feedback dialog"
          className="absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        {sent ? (
          <div className="py-4 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-secondary text-foreground">
              <CheckCircle2 className="size-5" />
            </div>
            <h2
              id="feedback-modal-title"
              className="mt-4 font-display text-2xl font-semibold text-foreground"
            >
              Thank you for the feedback
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Your note has been sent privately to {SITE_CONFIG.studioName}.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 inline-flex h-10 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              <MessageSquare className="size-3.5" />
              <span>Private Studio Feedback</span>
            </div>
            <h2
              id="feedback-modal-title"
              className="mt-1.5 font-display text-2xl font-semibold text-foreground"
            >
              Send us feedback
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Share a design request, site suggestion, or note for {SITE_CONFIG.artisan.name}. Only studio admins can read feedback.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="feedback-message" className="sr-only">
                  Your feedback message
                </label>
                <textarea
                  id="feedback-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={MAX_FEEDBACK_LENGTH}
                  placeholder="Tell us what you liked, or what kind of cement designs you want to see next…"
                  style={{ minHeight: "140px", maxHeight: "280px" }}
                  className="h-36 min-h-[140px] max-h-[280px] w-full min-w-0 resize-y overflow-y-auto rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground transition focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                  required
                />
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>1–{MAX_FEEDBACK_LENGTH} characters</span>
                  <span>
                    {message.length} / {MAX_FEEDBACK_LENGTH}
                  </span>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center justify-center rounded-full border border-input bg-background px-5 text-sm font-medium text-foreground transition hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || trimmedLength === 0}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  <span>{submitting ? "Sending…" : "Send feedback"}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
