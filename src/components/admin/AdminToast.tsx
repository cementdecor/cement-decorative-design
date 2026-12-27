"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
} from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

export const TOAST_DURATION_MS = 3000;
export const TOAST_EXIT_MS = 320;
export const TOAST_REDUCED_EXIT_MS = 120;

export interface AdminToastMessage {
  id: number;
  kind: "success" | "error";
  text: string;
}

interface AdminToastProps {
  toast: AdminToastMessage | null;
  onDismiss: (id: number) => void;
  durationMs?: number;
}

function getExitDurationMs(): number {
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return TOAST_REDUCED_EXIT_MS;
  }
  return TOAST_EXIT_MS;
}

export function AdminToast({
  toast,
  onDismiss,
  durationMs = TOAST_DURATION_MS,
}: AdminToastProps) {
  return (
    <div
      role="region"
      aria-label="Notifications"
      data-testid="admin-toast-region"
      className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-full sm:max-w-sm sm:justify-end"
    >
      {toast && (
        <AdminToastItem
          key={toast.id}
          toast={toast}
          durationMs={durationMs}
          onDismiss={onDismiss}
        />
      )}
    </div>
  );
}

interface AdminToastItemProps {
  toast: AdminToastMessage;
  durationMs: number;
  onDismiss: (id: number) => void;
}

function AdminToastItem({
  toast,
  durationMs,
  onDismiss,
}: AdminToastItemProps) {
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);

  const closingRef = useRef(false);
  const dismissTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const remainingRef = useRef<number>(durationMs);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const clearAutoDismissTimer = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const startClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearAutoDismissTimer();
    setClosing(true);

    const exitMs = getExitDurationMs();
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      onDismissRef.current(toast.id);
    }, exitMs);
  }, [clearAutoDismissTimer, toast.id]);

  const scheduleAutoDismiss = useCallback(
    (delayMs: number) => {
      clearAutoDismissTimer();
      startedAtRef.current = Date.now();
      dismissTimerRef.current = window.setTimeout(() => {
        dismissTimerRef.current = null;
        startClose();
      }, Math.max(0, delayMs));
    },
    [clearAutoDismissTimer, startClose]
  );

  useEffect(() => {
    remainingRef.current = durationMs;
    scheduleAutoDismiss(durationMs);

    return () => {
      clearAutoDismissTimer();
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [clearAutoDismissTimer, durationMs, scheduleAutoDismiss]);

  function handleFocusCapture() {
    if (closingRef.current || paused) return;
    clearAutoDismissTimer();
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    setPaused(true);
  }

  function handleBlurCapture(event: FocusEvent<HTMLDivElement>) {
    if (closingRef.current) return;
    if (
      event.relatedTarget &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    setPaused(false);
    scheduleAutoDismiss(remainingRef.current);
  }

  const isError = toast.kind === "error";
  const progressStyle = {
    "--admin-toast-duration": `${durationMs}ms`,
  } as CSSProperties;

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      aria-atomic="true"
      data-testid="admin-toast"
      data-kind={toast.kind}
      data-state={closing ? "exiting" : "open"}
      data-closing={closing ? "true" : undefined}
      data-paused={paused ? "true" : undefined}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      style={progressStyle}
      className={`admin-toast pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl border bg-card px-4 py-3.5 shadow-soft ${
        isError ? "border-destructive/35" : "border-whatsapp/35"
      }`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
          isError
            ? "bg-destructive/12 text-destructive"
            : "bg-whatsapp/12 text-whatsapp"
        }`}
      >
        {isError ? (
          <AlertCircle className="size-4" />
        ) : (
          <CheckCircle2 className="size-4" />
        )}
      </span>

      <div className="min-w-0 flex-1 pr-1">
        <p
          data-testid="admin-toast-title"
          className={`text-sm font-semibold leading-tight ${
            isError ? "text-destructive" : "text-foreground"
          }`}
        >
          {isError ? "Failed" : "Success"}
        </p>
        <p
          data-testid="admin-toast-message"
          className="mt-1 break-words text-sm leading-snug text-muted-foreground"
        >
          {toast.text}
        </p>
      </div>

      <button
        type="button"
        onClick={startClose}
        data-testid="admin-toast-dismiss"
        aria-label="Dismiss notification"
        className="-mr-1 -mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>

      <div
        aria-hidden="true"
        className={`admin-toast-progress absolute inset-x-0 bottom-0 h-0.5 ${
          isError ? "bg-destructive/80" : "bg-whatsapp/80"
        }`}
      />
    </div>
  );
}
