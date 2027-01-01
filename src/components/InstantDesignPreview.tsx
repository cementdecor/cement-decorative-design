"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { ArrowLeft } from "lucide-react";
import {
  DesignInquiryCallout,
  DesignPrimaryActions,
} from "@/components/DesignPrimaryActions";
import { safeFeedThumbUrl, safeHdUrl } from "@/lib/admin-helpers";
import {
  clearPendingDesignPreview,
  getPendingDesignPreview,
  subscribePendingDesignPreview,
} from "@/lib/design-preview-store";
import type { FeedImageItem } from "@/lib/feed";

const SAFETY_CLEAR_MS = 25000;

function measureHeaderBottom(): number {
  if (typeof document === "undefined") return 65;
  const header = document.querySelector("header");
  if (!header) return 65;
  return Math.max(0, Math.round(header.getBoundingClientRect().bottom));
}

/**
 * Full-page instant preview shown immediately on DesignCard click while
 * Next.js fetches `/design/[id]`. Renders the already-cached w_480 thumb at
 * 0ms, fades in the exact same w_1600 HD URL in parallel, and displays real
 * working Save / WhatsApp / Copy link / Share / Inquire controls and links
 * immediately (no unloaded skeleton buttons). Cleared when DesignDetailContent mounts.
 */
export function InstantDesignPreview() {
  const pathname = usePathname();
  const [item, setItem] = useState<FeedImageItem | null>(() =>
    getPendingDesignPreview()
  );
  const [headerBottom, setHeaderBottom] = useState(65);
  const [hdLoaded, setHdLoaded] = useState(false);
  const [hdInstant, setHdInstant] = useState(false);
  const [hdError, setHdError] = useState(false);
  const [showSimilarSkeleton, setShowSimilarSkeleton] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const previewRef = useRef<HTMLDivElement | null>(null);
  const hdRef = useRef<HTMLImageElement | null>(null);
  const initialPathRef = useRef<string | null>(null);

  const setHdImgRef = useCallback((node: HTMLImageElement | null) => {
    hdRef.current = node;
    if (node && node.complete && node.naturalWidth > 0) {
      setHdInstant(true);
      setHdLoaded(true);
    }
  }, []);

  useEffect(() => {
    return subscribePendingDesignPreview((next) => {
      if (next) {
        initialPathRef.current = window.location.pathname;
        setHeaderBottom(measureHeaderBottom());
        setHdLoaded(false);
        setHdInstant(false);
        setHdError(false);
        setShowSimilarSkeleton(false);
        setStatusMessage("");
      } else {
        initialPathRef.current = null;
        setShowSimilarSkeleton(false);
        setStatusMessage("");
      }
      setItem(next);
    });
  }, []);

  // Keep top offset synced with live sticky <header> height so header stays interactive.
  useEffect(() => {
    if (!item) return;

    const updateTop = () => {
      setHeaderBottom(measureHeaderBottom());
    };

    updateTop();
    window.addEventListener("resize", updateTop);
    window.addEventListener("scroll", updateTop, { passive: true });

    const statusTimer = window.setTimeout(() => {
      setStatusMessage(
        `Showing ${item.title || "design"}. Loading comments and similar designs.`
      );
    }, 100);

    const skeletonTimer = window.setTimeout(() => {
      setShowSimilarSkeleton(true);
    }, 150);

    return () => {
      window.clearTimeout(statusTimer);
      window.clearTimeout(skeletonTimer);
      window.removeEventListener("resize", updateTop);
      window.removeEventListener("scroll", updateTop);
    };
  }, [item]);

  // Mark background page content (sibling <main> & <footer>) inert while open
  // so keyboard Tab focus and screen readers stay in <header> + preview only.
  useEffect(() => {
    if (!item) return;
    const previewEl = previewRef.current;
    if (!previewEl) return;

    const targets: HTMLElement[] = [];
    const parent = previewEl.parentElement;
    if (parent) {
      for (const child of Array.from(parent.children)) {
        if (child instanceof HTMLElement && child !== previewEl) {
          targets.push(child);
        }
      }
    }
    const footer = document.querySelector("footer");
    if (footer instanceof HTMLElement && !targets.includes(footer)) {
      targets.push(footer);
    }

    const activeEl = document.activeElement;
    const focusWasInsideBackground =
      activeEl instanceof Node && targets.some((el) => el.contains(activeEl));

    const previousInert = targets.map((el) => ({
      el,
      hadInert: el.hasAttribute("inert"),
    }));
    for (const { el } of previousInert) {
      el.inert = true;
    }

    if (focusWasInsideBackground) {
      previewEl.focus({ preventScroll: true });
    }

    return () => {
      for (const { el, hadInert } of previousInert) {
        el.inert = hadInert;
      }
    };
  }, [item]);

  // Clear automatically if user navigates somewhere else, presses Back, clicks a header link, searches, or times out.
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
      setHdInstant(true);
      setHdLoaded(true);
    }

    const timer = window.setTimeout(() => {
      clearPendingDesignPreview(item.id);
    }, SAFETY_CLEAR_MS);

    function onPopState() {
      clearPendingDesignPreview();
    }

    function onHeaderSearch() {
      clearPendingDesignPreview();
    }

    function onDocumentClick(e: MouseEvent) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      if (!(e.target instanceof Element)) return;
      const headerLink = e.target.closest("header a[href]");
      if (headerLink) {
        clearPendingDesignPreview();
      }
    }

    window.addEventListener("popstate", onPopState);
    window.addEventListener("cdd:search", onHeaderSearch);
    window.addEventListener("cdd:search-submit", onHeaderSearch);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("cdd:search", onHeaderSearch);
      window.removeEventListener("cdd:search-submit", onHeaderSearch);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [item, pathname]);

  if (!item) return null;

  const thumbUrl = item.thumbUrl ?? safeFeedThumbUrl(item.cloudinaryPublicId);
  const hdUrl = safeHdUrl(item.cloudinaryPublicId);
  const width =
    Number.isFinite(item.width) && item.width > 0 ? item.width : 1200;
  const height =
    Number.isFinite(item.height) && item.height > 0 ? item.height : 900;
  const ratio = width / height;
  const designTitle = item.title || item.categoryName;
  const altText = item.title || `${item.categoryName} decorative cement design`;
  const isMultiSlide = item.slideCount > 1;
  const imageBoxStyle: CSSProperties = {
    aspectRatio: `${width} / ${height}`,
    width: `min(100%, calc(var(--design-max-h) * ${ratio}))`,
  };

  function handleNavClick(e: ReactMouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    clearPendingDesignPreview();
  }

  return (
    <div
      ref={previewRef}
      tabIndex={-1}
      role="region"
      aria-label={designTitle}
      data-instant-design-preview="true"
      style={{ top: `${headerBottom}px` }}
      className="no-scrollbar fixed inset-x-0 bottom-0 z-30 overflow-y-auto overscroll-contain bg-background outline-none"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </p>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <Link
            href="/"
            onClick={handleNavClick}
            className="inline-flex items-center gap-1.5 font-medium transition hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            All designs
          </Link>
          {item.categorySlug && (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={`/category/${item.categorySlug}`}
                prefetch={false}
                onClick={handleNavClick}
                className="font-medium transition hover:text-foreground"
              >
                {item.categoryName}
              </Link>
            </>
          )}
        </div>

        <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
          {/* Left: instant w_480 cached thumbnail + parallel w_1600 HD fade-in */}
          <div className="relative flex min-w-0 flex-col justify-center gap-3 bg-secondary/35 p-3 sm:p-5 lg:p-6 [--design-max-h:50dvh] lg:[--design-max-h:74dvh]">
            {isMultiSlide ? (
              <>
                <div className="relative h-[var(--design-max-h)] w-full overflow-hidden rounded-xl border border-border/60 bg-muted/50 shadow-soft">
                  <div className="relative flex h-full w-full items-center justify-center bg-muted/40">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={altText}
                        width={width}
                        height={height}
                        decoding="async"
                        className="h-full w-full object-contain select-none"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-muted text-xs text-muted-foreground">
                        Preview unavailable
                      </div>
                    )}
                    {hdUrl && hdUrl !== thumbUrl && !hdError && (
                      <img
                        key={hdUrl}
                        ref={setHdImgRef}
                        src={hdUrl}
                        alt=""
                        aria-hidden="true"
                        width={width}
                        height={height}
                        decoding="async"
                        onLoad={() => setHdLoaded(true)}
                        onError={() => setHdError(true)}
                        className={`absolute inset-0 h-full w-full object-contain select-none ${
                          hdInstant
                            ? ""
                            : "transition-opacity duration-300 motion-reduce:transition-none"
                        } ${hdLoaded ? "opacity-100" : "opacity-0"}`}
                      />
                    )}
                  </div>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/68 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white"
                  >
                    1 / {item.slideCount}
                  </span>
                </div>
                {/* Reserve exact height for DesignImageCarousel dots/thumbnails so swap has 0px jump */}
                <div aria-hidden="true" className="h-6 sm:hidden" />
                <div aria-hidden="true" className="hidden h-[3.625rem] sm:block" />
              </>
            ) : (
              <div className="flex w-full items-center justify-center">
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
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-muted text-xs text-muted-foreground">
                      Preview unavailable
                    </div>
                  )}
                  {hdUrl && hdUrl !== thumbUrl && !hdError && (
                    <img
                      key={hdUrl}
                      ref={setHdImgRef}
                      src={hdUrl}
                      alt=""
                      aria-hidden="true"
                      width={width}
                      height={height}
                      decoding="async"
                      onLoad={() => setHdLoaded(true)}
                      onError={() => setHdError(true)}
                      className={`absolute inset-0 h-full w-full object-cover ${
                        hdInstant
                          ? ""
                          : "transition-opacity duration-300 motion-reduce:transition-none"
                      } ${hdLoaded ? "opacity-100" : "opacity-0"}`}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/[0.06]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: instant metadata + live interactive action buttons */}
          <div className="flex min-w-0 flex-col border-t border-border bg-card lg:border-t-0 lg:border-l">
            <div className="flex-1 space-y-5 p-4 sm:p-6">
              <div>
                <div className="mb-3">
                  {item.categorySlug ? (
                    <Link
                      href={`/category/${item.categorySlug}`}
                      prefetch={false}
                      onClick={handleNavClick}
                      className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition hover:bg-accent hover:text-foreground"
                    >
                      {item.categoryName}
                    </Link>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      {item.categoryName}
                    </span>
                  )}
                </div>

                <h1 className="break-words font-display text-2xl leading-tight font-semibold text-foreground sm:text-[1.75rem]">
                  {item.title || "Untitled design"}
                </h1>

                {item.description && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                )}

                <DesignPrimaryActions
                  designId={item.id}
                  designTitle={designTitle}
                  designDescription={item.description}
                  categoryName={item.categoryName}
                  clientOnly
                />
              </div>

              <DesignInquiryCallout
                designId={item.id}
                designTitle={designTitle}
                clientOnly
              />
            </div>
          </div>
        </div>

        {showSimilarSkeleton && (
          <section aria-hidden="true" className="mt-10">
            <h2 className="mb-5 font-display text-xl font-semibold text-foreground">
              More like this
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="aspect-[4/5] animate-pulse rounded-xl bg-muted motion-reduce:animate-none"
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
