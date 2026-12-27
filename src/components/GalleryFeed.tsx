"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageOff, Loader2, SearchX, X } from "lucide-react";
import { DesignCard } from "@/components/DesignCard";
import { DetailModal } from "@/components/DetailModal";
import { useViewer } from "@/components/ViewerProvider";
import { DEFAULT_FEED_LIMIT, type FeedImageItem, type FeedPage, type SimpleFeedBatch } from "@/lib/feed";
import { normalizeSearchInput } from "@/lib/search";

const SEARCH_DEBOUNCE_MS = 320;
const INITIAL_AUTO_LOAD_PAGES = 4;
const NEXT_AUTO_LOAD_STEP = 2;

interface GalleryFeedProps {
  initialItems: FeedImageItem[];
  initialNextCursor: string | null;
  initialHasMore?: boolean;
  feedMode?: "home" | "category";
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
  initialHasMore,
  feedMode = "category",
  categorySlug,
  categoryName,
  enableSearchListener = false,
  headingTitle,
}: GalleryFeedProps) {
  const { user, authLoaded } = useViewer();
  const isHomeMode = feedMode === "home";
  const resolvedInitialHasMore =
    typeof initialHasMore === "boolean"
      ? initialHasMore
      : Boolean(initialNextCursor);

  const [pages, setPages] = useState<FeedImageItem[][]>(() =>
    initialItems.length > 0 ? [initialItems] : []
  );
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [hasMore, setHasMore] = useState<boolean>(resolvedInitialHasMore);
  const [autoLoadLimitPages, setAutoLoadLimitPages] = useState<number>(
    INITIAL_AUTO_LOAD_PAGES
  );
  const [waitingForPersonal, setWaitingForPersonal] = useState<boolean>(false);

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
  const hasMoreRef = useRef<boolean>(resolvedInitialHasMore);
  const activeQueryRef = useRef("");
  const errorRef = useRef<string | null>(null);
  const inFlightQueryRef = useRef<string | null>(null);
  const lastSucceededQueryRef = useRef<string | null>(null);
  const hydratedInitialQueryRef = useRef(false);
  const didMountResetRef = useRef(false);
  const selectedDesignRef = useRef<FeedImageItem | null>(null);

  const shownIdsRef = useRef<Set<string>>(
    new Set(initialItems.map((item) => item.id))
  );
  const homeOrderModeRef = useRef<"guest" | "personal">("guest");
  const personalCheckedUserIdRef = useRef<string | null>(null);

  nextCursorRef.current = nextCursor;
  hasMoreRef.current = hasMore;
  activeQueryRef.current = activeQuery;
  errorRef.current = error;
  selectedDesignRef.current = selectedDesign;

  // Reset if server props update (e.g. navigation between /category/[slug] pages)
  useEffect(() => {
    if (!didMountResetRef.current) {
      didMountResetRef.current = true;
      return;
    }
    setPages(initialItems.length > 0 ? [initialItems] : []);
    setNextCursor(initialNextCursor);
    setHasMore(
      typeof initialHasMore === "boolean"
        ? initialHasMore
        : Boolean(initialNextCursor)
    );
    setAutoLoadLimitPages(INITIAL_AUTO_LOAD_PAGES);
    setActiveQuery("");
    setSearching(false);
    setLoadingMore(false);
    setError(null);
    setErrorSource(null);
    loadingMoreRef.current = false;
    inFlightQueryRef.current = null;
    lastSucceededQueryRef.current = null;
    shownIdsRef.current = new Set(initialItems.map((item) => item.id));
    homeOrderModeRef.current = "guest";
  }, [initialItems, initialNextCursor, initialHasMore, categorySlug]);

  // Signed-in Home Feed personal ordering (waits for authLoaded; blocks page 2 until settled).
  useEffect(() => {
    if (!isHomeMode || !authLoaded) return;

    const currentUserId = user?.id ?? null;
    if (!currentUserId) {
      homeOrderModeRef.current = "guest";
      personalCheckedUserIdRef.current = null;
      setWaitingForPersonal(false);
      return;
    }

    if (personalCheckedUserIdRef.current === currentUserId) return;
    if (activeQueryRef.current) {
      personalCheckedUserIdRef.current = currentUserId;
      return;
    }

    personalCheckedUserIdRef.current = currentUserId;
    let cancelled = false;
    let settled = false;
    setWaitingForPersonal(true);

    const controller = new AbortController();
    fetch("/api/images", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "home",
        personal: true,
        exclude: [],
        limit: DEFAULT_FEED_LIMIT,
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as SimpleFeedBatch | null;
      })
      .then((payload) => {
        if (cancelled) return;
        settled = true;
        if (!payload || !Array.isArray(payload.items)) return;
        const canSwapPage1 =
          typeof window !== "undefined" &&
          window.scrollY < 120 &&
          selectedDesignRef.current === null &&
          !activeQueryRef.current;

        if (canSwapPage1) {
          setPages(payload.items.length > 0 ? [payload.items] : []);
          setHasMore(Boolean(payload.hasMore));
          setAutoLoadLimitPages(INITIAL_AUTO_LOAD_PAGES);
          shownIdsRef.current = new Set(payload.items.map((item) => item.id));
          homeOrderModeRef.current = "personal";
        } else {
          // Leave SSR page 1 untouched so the user never experiences a scroll jump.
          homeOrderModeRef.current = "guest";
        }
      })
      .catch(() => {
        if (cancelled) return;
        settled = true;
        // Silent fallback to guest order on network errors.
        homeOrderModeRef.current = "guest";
      })
      .finally(() => {
        if (!cancelled) {
          setWaitingForPersonal(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (!settled && personalCheckedUserIdRef.current === currentUserId) {
        personalCheckedUserIdRef.current = null;
      }
      setWaitingForPersonal(false);
    };
  }, [isHomeMode, authLoaded, user?.id]);

  const totalLoaded = useMemo(
    () => pages.reduce((sum, batch) => sum + batch.length, 0),
    [pages]
  );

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
        setAutoLoadLimitPages(INITIAL_AUTO_LOAD_PAGES);
        setPages(initialItems.length > 0 ? [initialItems] : []);
        setNextCursor(initialNextCursor);
        setHasMore(resolvedInitialHasMore);
        shownIdsRef.current = new Set(initialItems.map((item) => item.id));
        homeOrderModeRef.current = "guest";
        return;
      }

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
      setAutoLoadLimitPages(INITIAL_AUTO_LOAD_PAGES);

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
        setHasMore(Boolean(payload?.nextCursor));
        shownIdsRef.current = new Set(items.map((item) => item.id));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        inFlightQueryRef.current = null;
        lastSucceededQueryRef.current = null;
        setPages([]);
        setNextCursor(null);
        setHasMore(false);
        setErrorSource("search");
        setError(
          err instanceof Error ? err.message : "Could not search designs."
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [
      categorySlug,
      enableSearchListener,
      initialItems,
      initialNextCursor,
      resolvedInitialHasMore,
    ]
  );

  useEffect(() => {
    if (!enableSearchListener) return;

    if (!hydratedInitialQueryRef.current) {
      hydratedInitialQueryRef.current = true;
      const initialQ = normalizeSearchInput(
        new URLSearchParams(window.location.search).get("q")
      ).trim();
      if (initialQ) {
        void runSearch(initialQ, { updateUrl: false, scrollToGallery: true });
      }
    }

    function onSearchInput(event: Event) {
      const detail = (event as CustomEvent<string>).detail ?? "";
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void runSearch(detail, {
          updateUrl: true,
          scrollToGallery: !activeQueryRef.current && Boolean(detail.trim()),
        });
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
    const isUsingHomePost = isHomeMode && !activeQueryRef.current;

    if (
      loadingMoreRef.current ||
      searching ||
      (isUsingHomePost && waitingForPersonal)
    ) {
      return;
    }

    if (isUsingHomePost) {
      if (!hasMoreRef.current) return;
    } else if (!nextCursorRef.current) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    setErrorSource(null);

    const seq = requestSeqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (isUsingHomePost) {
        const res = await fetch("/api/images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "home",
            personal: homeOrderModeRef.current === "personal",
            exclude: Array.from(shownIdsRef.current),
            limit: DEFAULT_FEED_LIMIT,
          }),
          signal: controller.signal,
        });

        const payload = (await res.json().catch(() => null)) as
          | (SimpleFeedBatch & { error?: string })
          | null;

        if (!res.ok) {
          throw new Error(payload?.error || "Could not load more designs.");
        }

        if (seq !== requestSeqRef.current) return;

        const freshItems = (payload?.items ?? []).filter(
          (item) => !shownIdsRef.current.has(item.id)
        );
        for (const item of freshItems) {
          shownIdsRef.current.add(item.id);
        }
        if (freshItems.length > 0) {
          setPages((prev) => [...prev, freshItems]);
        }
        setHasMore(Boolean(payload?.hasMore));
      } else {
        const cursor = nextCursorRef.current!;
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
          (item) => !shownIdsRef.current.has(item.id)
        );
        for (const item of freshItems) {
          shownIdsRef.current.add(item.id);
        }
        if (freshItems.length > 0) {
          setPages((prev) => [...prev, freshItems]);
        }
        const next = payload?.nextCursor ?? null;
        setNextCursor(next);
        setHasMore(Boolean(next));
      }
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
  }, [isHomeMode, categorySlug, searching, waitingForPersonal]);

  const canAutoLoadMore = pages.length < autoLoadLimitPages;
  const showLoadMore =
    !searching && (isHomeMode && !activeQuery ? hasMore : Boolean(nextCursor));

  useEffect(() => {
    const el = sentinelRef.current;
    if (
      !el ||
      !showLoadMore ||
      error ||
      !canAutoLoadMore ||
      (isHomeMode && !activeQuery && waitingForPersonal)
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "300px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [
    showLoadMore,
    error,
    canAutoLoadMore,
    isHomeMode,
    activeQuery,
    waitingForPersonal,
    loadMore,
  ]);

  function handleManualLoadMore() {
    setAutoLoadLimitPages(pages.length + NEXT_AUTO_LOAD_STEP);
    void loadMore();
  }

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
                  : `${totalLoaded}${hasMore ? "+" : ""} matching design${totalLoaded === 1 && !hasMore ? "" : "s"}`}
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
              if (errorSource === "loadMore" && totalLoaded > 0) {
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

      {/* Load More Button & Infinite Scroll Sentinel (4 -> +2 -> +2 pacing) */}
      {showLoadMore && (
        <div className="mt-8 flex flex-col items-center gap-3">
          {!canAutoLoadMore ? (
            <button
              type="button"
              disabled={loadingMore || waitingForPersonal}
              onClick={handleManualLoadMore}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-input bg-card px-6 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loadingMore && <Loader2 className="size-4 animate-spin" />}
              <span>
                {loadingMore ? "Loading more designs…" : "Load more designs"}
              </span>
            </button>
          ) : (
            <div className="flex h-10 items-center justify-center">
              {loadingMore && (
                <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  <span>Loading more designs…</span>
                </span>
              )}
            </div>
          )}
          <div ref={sentinelRef} aria-hidden="true" className="h-2 w-full" />
        </div>
      )}

      {!showLoadMore && !searching && !error && totalLoaded > 0 && (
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
