"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { safeFeedThumbUrl, safeHdUrl } from "@/lib/admin-helpers";
import {
  clearPendingDesignPreview,
  getPendingDesignPreview,
  subscribePendingDesignPreview,
} from "@/lib/design-preview-store";
import type { FeedImageItem } from "@/lib/feed";

const SAFETY_CLEAR_MS = 25000;

/**
 * Full-page instant preview shown immediately on DesignCard click while
 * Next.js fetches `/design/[id]`. Renders the already-cached w_480 thumb at
 * 0ms and fades in the exact same w_1600 HD URL in parallel — zero extra
 * Cloudinary transforms or API calls. Cleared when DesignDetailContent mounts.
 */
export function InstantDesignPreview() {
  const pathname = usePathname();
  const [item, setItem] = useState<FeedImageItem | null>(() =>
    getPendingDesignPreview()
  );
  const [headerBottom, setHeaderBottom] = useState(65);
  const [hdLoaded, setHdLoaded] = useState(false);
  const [hdError, setHdError] = useState(false);
  const hdRef = useRef<HTMLImageElement>(null);
  const initialPathRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribePendingDesignPreview((next) => {
      if (next) {
        initialPathRef.current = window.location.pathname;
        setHdLoaded(false);
        setHdError(false);
      } else {
        initialPathRef.current = null;
      }
      setItem(next);
    });
  }, []);

  // Measure live sticky <header> height so the header remains interactive above.
  useEffect(() => {
    if (!item) return;

    const updateTop = () => {
      const header = document.querySelector("header");
      if (header) {
        setHeaderBottom(Math.max(0, Math.round(header.getBoundingClientRect().bottom)));
      }
    };

    updateTop();
    window.addEventListener("resize", updateTop);
    window.addEventListener("scroll", updateTop, { passive: true });
    return () => {
      window.removeEventListener("resize", updateTop);
      window.removeEventListener("scroll", updateTop);
    };
  }, [item]);

  // Clear automatically if user navigates somewhere else, presses Back, taps header, or times out.
  useEffect(() => {
    if (!item) return;

    const targetPath = `/design/${item.id}`;
    if (
      initialPathRef.current !== null &&
      pathname !== initialPathRef.current &&
      pathname !== targetPath
    ) {
      clearPendingDesignPreview();
      return;
    }

    const img = hdRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setHdLoaded(true);
    }

    const timer = window.setTimeout(() => {
      clearPendingDesignPreview(item.id);
    }, SAFETY_CLEAR_MS);

    function onPopState() {
      clearPendingDesignPreview();
    }

    function onDocumentClick(e: MouseEvent) {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest("header")) {
        clearPendingDesignPreview();
      }
    }

    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [item, pathname]);

  if (!item) return null;

  const thumbUrl = item.thumbUrl ?? safeFeedThumbUrl(item.cloudinaryPublicId);
  const hdUrl = safeHdUrl(item.cloudinaryPublicId);
  const width = Math.max(1, item.width || 1200);
  const height = Math.max(1, item.height || 900);
  const ratio = width / height;
  const altText = item.title || `${item.categoryName} decorative cement design`;
  const imageBoxStyle: CSSProperties = {
    aspectRatio: `${width} / ${height}`,
    width: `min(100%, calc(var(--design-max-h) * ${ratio}))`,
  };

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={`Loading ${item.title || "design"}`}
      data-instant-design-preview="true"
      style={{ top: `${headerBottom}px` }}
      className="fixed inset-x-0 bottom-0 z-30 overflow-y-auto overscroll-contain bg-background"
    >
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ArrowLeft className="size-4" />
            All designs
          </span>
          {item.categorySlug && (
            <>
              <span aria-hidden="true">/</span>
              <span className="font-medium">{item.categoryName}</span>
            </>
          )}
        </div>

        <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
          {/* Left: instant w_480 cached thumbnail + parallel w_1600 HD fade-in */}
          <div className="relative flex min-w-0 items-center justify-center bg-secondary/35 p-3 sm:p-5 lg:p-6 [--design-max-h:50dvh] lg:[--design-max-h:74dvh]">
            <div
              className="relative overflow-hidden rounded-xl bg-muted shadow-soft"
              style={imageBoxStyle}
            >
              {thumbUrl ? (
                <img
                  src={thumbUrl}
                  alt={altText}
                  width={width}
                  height={height}
                  decoding="async"
                  className={`h-full w-full ${item.slideCount > 1 ? "object-contain" : "object-cover"}`}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-muted text-xs text-muted-foreground">
                  Preview unavailable
                </div>
              )}
              {hdUrl && hdUrl !== thumbUrl && !hdError && (
                <img
                  key={hdUrl}
                  ref={hdRef}
                  src={hdUrl}
                  alt=""
                  aria-hidden="true"
                  width={width}
                  height={height}
                  decoding="async"
                  onLoad={() => setHdLoaded(true)}
                  onError={() => setHdError(true)}
                  className={`absolute inset-0 h-full w-full transition-opacity duration-300 motion-reduce:transition-none ${
                    item.slideCount > 1 ? "object-contain" : "object-cover"
                  } ${hdLoaded ? "opacity-100" : "opacity-0"}`}
                />
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/[0.06]"
              />
            </div>
          </div>

          {/* Right: instant metadata + subtle loading placeholders */}
          <div className="flex min-w-0 flex-col border-t border-border bg-card lg:border-t-0 lg:border-l">
            <div className="flex-1 space-y-5 p-4 sm:p-6">
              <div>
                <div className="mb-3">
                  <span className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {item.categoryName}
                  </span>
                </div>

                <h1 className="break-words font-display text-2xl leading-tight font-semibold text-foreground sm:text-[1.75rem]">
                  {item.title || "Untitled design"}
                </h1>

                {item.description && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <div className="h-9 w-20 animate-pulse rounded-full bg-muted" />
                  <div className="h-9 w-28 animate-pulse rounded-full bg-muted" />
                  <div className="h-9 w-24 animate-pulse rounded-full bg-muted" />
                </div>

                <div className="mt-5 inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Loading full details…</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
