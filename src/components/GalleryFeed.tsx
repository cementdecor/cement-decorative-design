"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageOff, Loader2, SearchX, X } from "lucide-react";
import { DesignCard } from "@/components/DesignCard";
import { DetailModal } from "@/components/DetailModal";
import type { FeedImageItem, FeedPage } from "@/lib/feed";
import { normalizeSearchInput } from "@/lib/search";

const SEARCH_DEBOUNCE_MS = 320;
const AUTO_INFINITE_SCROLL_PAGES = 2;

interface GalleryFeedProps {
  initialItems: FeedImageItem[];
  initialNextCursor: string | null;
  categorySlug?: string;
  categoryName?: string;
  enableSearchListener?: boolean;
  headingTitle?: string;
}

function buildFeedApiUrl(params: {
  q?: string;
  categorySlug?: string;
  cursor?: string | null;
}): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.categorySlug) qs.set("category", params.categorySlug);
  if (params.cursor) qs.set("cursor", params.cursor);
  const queryString = qs.toString();
  return queryString ? `/api/images?${queryString}` : "/api/images";
}

function syncBrowserSearchUrl(nextQuery: string) {
  if (typeof window === "undefined") return;
  const clamped = normalizeSearchInput(nextQuery).trim();
  const url = new URL(window.location.href);
  if (clamped) {
    url.searchParams.set("q", clamped);
  } else {
    url.searchParams.delete("q");
  }
  const nextHref = `${url.pathname}${url.search}${url.hash}`;
  const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextHref !== currentHref) {
    window.history.replaceState({}, "", nextHref);
  }
}

export function GalleryFeed({
  initialItems,
  initialNextCursor,
  categorySlug,
  categoryName,
  enableSearchListener = false,
  headingTitle,
}: GalleryFeedProps) {
  const [pages, setPages] = useState<FeedImageItem[][]>(() =>
    initialItems.length > 0 ? [initialItems] : []
  );
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [activeQuery, setActiveQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorSource, setErrorSource] = useState<"search" | "loadMore" | null>(
    null
  );
  const [selectedDesign, setSelectedDesign] = useState<FeedImageItem | null>(
    null
  );

  const sentinelRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const nextCursorRef = useRef<string | null>(initialNextCursor);
  const activeQueryRef = useRef("");
  const errorRef = useRef<string | null>(null);
  const inFlightQueryRef = useRef<string | null>(null);
  const lastSucceededQueryRef = useRef<string | null>(null);
  const hydratedInitialQueryRef = useRef(false);
  const didMountResetRef = useRef(false);

  nextCursorRef.current = nextCursor;
  activeQueryRef.current = activeQuery;
  errorRef.current = error;

  // Reset if server props update (e.g. navigation between /category/[slug] pages)
  useEffect(() => {
    if (!didMountResetRef.current) {
      didMountResetRef.current = true;
      return;
    }
    setPages(initialItems.length > 0 ? [initialItems] : []);
    setNextCursor(initialNextCursor);
    setActiveQuery("");
    setSearching(false);
    setLoadingMore(false);
    setError(null);
    setErrorSource(null);
    loadingMoreRef.current = false;
    inFlightQueryRef.current = null;
    lastSucceededQueryRef.current = null;
  }, [initialItems, initialNextCursor, categorySlug]);

  const totalLoaded = useMemo(
    () => pages.reduce((sum, batch) => sum + batch.length, 0),
    [pages]
  );

  const loadedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const batch of pages) {
      for (const item of batch) ids.add(item.id);
    }
    return ids;
  }, [pages]);

  const runSearch = useCallback(
    async (
      rawValue: string,
      options: {
        updateUrl?: boolean;
        scrollToGallery?: boolean;
        force?: boolean;
      } = {}
    ) => {
      const trimmed = normalizeSearchInput(rawValue).trim();

      if (options.updateUrl && enableSearchListener) {
        syncBrowserSearchUrl(trimmed);
      }

      if (options.scrollToGallery && trimmed) {
        document
          .getElementById("galleryStart")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      if (!trimmed) {
        abortRef.current?.abort();
        requestSeqRef.current += 1;
        loadingMoreRef.current = false;
        inFlightQueryRef.current = null;
        lastSucceededQueryRef.current = null;
        setLoadingMore(false);
        setError(null);
        setErrorSource(null);
        setActiveQuery("");
        setSearching(false);
        setPages(initialItems.length > 0 ? [initialItems] : []);
        setNextCursor(initialNextCursor);
        return;
      }

      // Deduplicate identical in-flight or already-displayed queries.
      if (!options.force) {
        if (inFlightQueryRef.current === trimmed) {
          return;
        }
        if (lastSucceededQueryRef.current === trimmed && !errorRef.current) {
          return;
        }
      }

      abortRef.current?.abort();
      const seq = ++requestSeqRef.current;
      loadingMoreRef.current = false;
      inFlightQueryRef.current = trimmed;
      setLoadingMore(false);
      setError(null);
      setErrorSource(null);

      const controller = new AbortController();
      abortRef.current = controller;
      setActiveQuery(trimmed);
      setSearching(true);

      try {
        const res = await fetch(
          buildFeedApiUrl({ q: trimmed, categorySlug }),
          { signal: controller.signal }
        );
        const payload = (await res.json().catch(() => null)) as
          | (FeedPage & { error?: string })
          | null;

        if (!res.ok) {
          throw new Error(payload?.error || "Could not search designs.");
        }

        if (seq !== requestSeqRef.current) return;
        const items = payload?.items ?? [];
        inFlightQueryRef.current = null;
        lastSucceededQueryRef.current = trimmed;
        setPages(items.length > 0 ? [items] : []);
        setNextCursor(payload?.nextCursor ?? null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        inFlightQueryRef.current = null;
        lastSucceededQueryRef.current = null;
        setPages([]);
        setNextCursor(null);
        setErrorSource("search");
        setError(err instanceof Error ? err.message : "Could not search designs.");
      } finally {
        if (seq === requestSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [categorySlug, enableSearchListener, initialItems, initialNextCursor]
  );

  useEffect(() => {
    if (!enableSearchListener) return;

    if (!hydratedInitialQueryRef.current) {
      hydratedInitialQueryRef.current = true;
      const initialQ = normalizeSearchInput(
        new URLSearchParams(window.location.search).get("q")
      ).trim();
      if (initialQ) {
        void runSearch(initialQ, { updateUrl: false });
      }
    }

    function onSearchInput(event: Event) {
      const detail = (event as CustomEvent<string>).detail ?? "";
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void runSearch(detail, { updateUrl: true });
      }, SEARCH_DEBOUNCE_MS);
    }

    function onSearchSubmit(event: Event) {
      const detail = (event as CustomEvent<string>).detail ?? "";
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      void runSearch(detail, { updateUrl: true, scrollToGallery: true });
    }

    function onPopState() {
      const nextQ = normalizeSearchInput(
        new URLSearchParams(window.location.search).get("q")
      ).trim();
      if (nextQ === activeQueryRef.current) return;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      window.dispatchEvent(new CustomEvent("cdd:search-sync", { detail: nextQ }));
      void runSearch(nextQ, { updateUrl: false });
    }

    window.addEventListener("cdd:search", onSearchInput);
    window.addEventListener("cdd:search-submit", onSearchSubmit);
    window.addEventListener("popstate", onPopState);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      abortRef.current?.abort();
      inFlightQueryRef.current = null;
      window.removeEventListener("cdd:search", onSearchInput);
      window.removeEventListener("cdd:search-submit", onSearchSubmit);
      window.removeEventListener("popstate", onPopState);
    };
  }, [enableSearchListener, runSearch]);

  const loadMore = useCallback(async () => {
    const cursor = nextCursorRef.current;
    if (!cursor || loadingMoreRef.current || searching) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    setErrorSource(null);

    const seq = requestSeqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(
        buildFeedApiUrl({
          q: activeQueryRef.current || undefined,
          categorySlug,
          cursor,
        }),
        { signal: controller.signal }
      );
      const payload = (await res.json().catch(() => null)) as
        | (FeedPage & { error?: string })
        | null;

      if (!res.ok) {
        throw new Error(payload?.error || "Could not load more designs.");
      }

      if (seq !== requestSeqRef.current) return;

      const freshItems = (payload?.items ?? []).filter(
        (item) => !loadedIds.has(item.id)
      );
      if (freshItems.length > 0) {
        setPages((prev) => [...prev, freshItems]);
      }
      setNextCursor(payload?.nextCursor ?? null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== requestSeqRef.current) return;
      setErrorSource("loadMore");
      setError(
        err instanceof Error ? err.message : "Could not load more designs."
      );
    } finally {
      if (seq === requestSeqRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [categorySlug, loadedIds, searching]);

  const canAutoLoadMore = pages.length < AUTO_INFINITE_SCROLL_PAGES;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !nextCursor || searching || error || !canAutoLoadMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "120px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [nextCursor, searching, error, canAutoLoadMore, loadMore]);

  function handleClearSearch() {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    window.dispatchEvent(new CustomEvent("cdd:search-sync", { detail: "" }));
    void runSearch("", { updateUrl: true });
  }

  const showVisibleHeading = Boolean(activeQuery || searching || headingTitle);

  return (
    <div>
      {/* Header Row / Active Search Banner */}
      {showVisibleHeading ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2
              id="latest-designs-heading"
              className="break-words font-display text-2xl font-semibold text-foreground sm:text-3xl"
            >
              {activeQuery ? `Results for “${activeQuery}”` : headingTitle}
            </h2>
            {activeQuery && !searching && !error && (
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                {totalLoaded === 0
                  ? "No matching designs found"
                  : `${totalLoaded}${nextCursor ? "+" : ""} matching design${totalLoaded === 1 && !nextCursor ? "" : "s"}`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {searching && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Searching…
              </span>
            )}
            {activeQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-card px-3 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
              >
                <X className="size-3.5" />
                Clear search
              </button>
            )}
          </div>
        </div>
      ) : (
        <h2 id="latest-designs-heading" className="sr-only">
          {categoryName ? `${categoryName} gallery` : "Designs gallery"}
        </h2>
      )}

      {/* Empty States */}
      {!searching && totalLoaded === 0 && !error && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
          {activeQuery ? (
            <>
              <SearchX className="size-8 text-muted-foreground" />
              <h3 className="mt-4 font-display text-lg font-semibold text-foreground">
                No designs match “{activeQuery}”
              </h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Try another keyword like ceiling, pillar, peacock, floral, or clear your search to browse everything.
              </p>
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-6 inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
              >
                Show all designs
              </button>
            </>
          ) : (
            <>
              <ImageOff className="size-8 text-muted-foreground" />
              <h3 className="mt-4 font-display text-lg font-semibold text-foreground">
                {categoryName
                  ? `No designs in ${categoryName} yet`
                  : "No designs uploaded yet"}
              </h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Check back soon as new decorative cement work is added to the studio gallery.
              </p>
              {categorySlug && (
                <Link
                  href="/"
                  className="mt-6 inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
                >
                  Browse all categories
                </Link>
              )}
            </>
          )}
        </div>
      )}

      {/* Masonry Batches — rendering per-page blocks prevents reflow/scroll-jump on infinite append */}
      {pages.length > 0 && (
        <div className={searching ? "opacity-60 transition-opacity" : undefined}>
          {pages.map((batch, batchIndex) => (
            <div
              key={batchIndex}
              className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4"
            >
              {batch.map((item) => (
                <DesignCard
                  key={item.id}
                  item={item}
                  hideCategoryLink={Boolean(categorySlug)}
                  onSelect={setSelectedDesign}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Error + Retry */}
      {error && (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              if (errorSource === "loadMore" && nextCursor && totalLoaded > 0) {
                void loadMore();
              } else {
                void runSearch(activeQuery, { updateUrl: false, force: true });
              }
            }}
            className="inline-flex h-8 items-center rounded-full border border-destructive/30 bg-card px-3.5 text-xs font-medium text-foreground transition hover:bg-accent"
          >
            Try again
          </button>
        </div>
      )}

      {/* Load More Button & Infinite Scroll Sentinel */}
      {nextCursor && !searching && (
        <div className="mt-8 flex flex-col items-center gap-3">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-input bg-card px-6 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loadingMore && <Loader2 className="size-4 animate-spin" />}
            <span>{loadingMore ? "Loading more designs…" : "Load more designs"}</span>
          </button>
          <div ref={sentinelRef} aria-hidden="true" className="mt-6 h-2 w-full" />
        </div>
      )}

      {!nextCursor && !searching && !error && totalLoaded > 0 && (
        <p className="mt-8 text-center text-xs text-muted-foreground">
          Showing all {totalLoaded} design{totalLoaded === 1 ? "" : "s"}
        </p>
      )}

      <DetailModal
        design={selectedDesign}
        onClose={() => setSelectedDesign(null)}
        onSelectDesign={setSelectedDesign}
      />
    </div>
  );
}
