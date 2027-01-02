"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import type { DesignSlide } from "@/lib/feed";

interface DesignImageCarouselProps {
  slides: DesignSlide[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onOpenLightbox: (index: number) => void;
  onPreloadLightbox?: () => void;
  altText: string;
  designTitle: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getSlideOffsetLeft(track: HTMLDivElement, index: number): number {
  const slideEl = track.children.item(index) as HTMLElement | null;
  if (!slideEl) {
    return index * track.clientWidth;
  }
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  return Math.min(maxScroll, Math.max(0, slideEl.offsetLeft));
}

function findNearestSlideIndex(track: HTMLDivElement, count: number): number {
  if (count <= 1 || track.clientWidth <= 0) return 0;
  const viewCenter = track.scrollLeft + track.clientWidth / 2;
  let closest = 0;
  let minDistance = Infinity;

  const maxIdx = Math.min(count, track.children.length);
  for (let i = 0; i < maxIdx; i++) {
    const el = track.children.item(i) as HTMLElement | null;
    if (!el) continue;
    const itemCenter = el.offsetLeft + el.offsetWidth / 2;
    const dist = Math.abs(viewCenter - itemCenter);
    if (dist < minDistance) {
      minDistance = dist;
      closest = i;
    }
  }
  return closest;
}

function SlideImage({
  slide,
  alt,
  loadHd,
  eager = false,
}: {
  slide: DesignSlide;
  alt: string;
  loadHd: boolean;
  eager?: boolean;
}) {
  // Latch HD loading once requested so swiping back never unmounts/flashes the thumb.
  const [hdRequested, setHdRequested] = useState(loadHd);
  const [hdLoaded, setHdLoaded] = useState(false);
  const [hdInstant, setHdInstant] = useState(false);
  const [hdError, setHdError] = useState(false);
  const hdRef = useRef<HTMLImageElement | null>(null);

  if (loadHd && !hdRequested) {
    setHdRequested(true);
  }

  useEffect(() => {
    setHdError(false);
    const img = hdRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setHdInstant(true);
      setHdLoaded(true);
    }
  }, [slide.hdUrl, hdRequested]);

  const setHdImgRef = useCallback((node: HTMLImageElement | null) => {
    hdRef.current = node;
    if (node && node.complete && node.naturalWidth > 0) {
      setHdInstant(true);
      setHdLoaded(true);
    }
  }, []);

  const showHd = hdRequested && slide.hdUrl !== slide.thumbUrl && !hdError;

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <img
        src={slide.thumbUrl}
        alt={alt}
        width={slide.width}
        height={slide.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
      {showHd && (
        <img
          key={slide.hdUrl}
          ref={setHdImgRef}
          src={slide.hdUrl}
          alt=""
          aria-hidden="true"
          width={slide.width}
          height={slide.height}
          decoding="async"
          draggable={false}
          onLoad={() => setHdLoaded(true)}
          onError={() => setHdError(true)}
          className={`absolute inset-0 h-full w-full object-contain select-none ${
            hdInstant ? "" : "transition-opacity duration-300 motion-reduce:transition-none"
          } ${hdLoaded ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

export function DesignImageCarousel({
  slides,
  activeIndex,
  onActiveIndexChange,
  onOpenLightbox,
  onPreloadLightbox,
  altText,
  designTitle,
}: DesignImageCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const prevBtnRef = useRef<HTMLButtonElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);

  const clampedPropIndex = Math.min(
    Math.max(0, activeIndex),
    Math.max(0, slides.length - 1)
  );
  const slidesKey = slides.map((s) => s.id).join("|");

  // Keep live UI indicator state local so swiping never re-renders the entire detail page.
  const [visualIndex, setVisualIndex] = useState(clampedPropIndex);
  const [settledIndex, setSettledIndex] = useState(clampedPropIndex);
  const [statusMessage, setStatusMessage] = useState("");

  const [singleHdLoaded, setSingleHdLoaded] = useState(false);
  const [singleHdInstant, setSingleHdInstant] = useState(false);
  const [singleHdError, setSingleHdError] = useState(false);
  const singleHdRef = useRef<HTMLImageElement>(null);

  const visualIndexRef = useRef(visualIndex);
  visualIndexRef.current = visualIndex;
  const propIndexRef = useRef(clampedPropIndex);
  propIndexRef.current = clampedPropIndex;
  const prevPropIndexRef = useRef(clampedPropIndex);
  const lastReportedIndexRef = useRef(clampedPropIndex);
  const lastAnnouncedIndexRef = useRef(clampedPropIndex);
  const lastSlidesKeyRef = useRef(slidesKey);
  const didInitialAlignRef = useRef(false);
  const pendingTargetRef = useRef<number | null>(null);
  const pendingStartScrollLeftRef = useRef<number | null>(null);
  const pendingScrollSeqRef = useRef(0);
  const activeTouchesRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrollFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const droppedScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  onActiveIndexChangeRef.current = onActiveIndexChange;

  const safeIndex = Math.min(
    Math.max(0, visualIndex),
    Math.max(0, slides.length - 1)
  );
  const primary = slides[0] ?? null;

  useEffect(() => {
    setSingleHdLoaded(false);
    setSingleHdInstant(false);
    setSingleHdError(false);
    const img = singleHdRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setSingleHdInstant(true);
      setSingleHdLoaded(true);
    }
  }, [primary?.hdUrl]);

  const clearScheduledWork = useCallback(() => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    if (scrollFallbackTimerRef.current !== null) {
      clearTimeout(scrollFallbackTimerRef.current);
      scrollFallbackTimerRef.current = null;
    }
    if (droppedScrollTimerRef.current !== null) {
      clearTimeout(droppedScrollTimerRef.current);
      droppedScrollTimerRef.current = null;
    }
  }, []);

  const cancelPendingTarget = useCallback(() => {
    pendingScrollSeqRef.current += 1;
    pendingTargetRef.current = null;
    pendingStartScrollLeftRef.current = null;
    if (droppedScrollTimerRef.current !== null) {
      clearTimeout(droppedScrollTimerRef.current);
      droppedScrollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledWork();
    };
  }, [clearScheduledWork]);

  const commitSettledIndex = useCallback(
    (index: number) => {
      const clamped = Math.min(
        Math.max(0, index),
        Math.max(0, slides.length - 1)
      );
      cancelPendingTarget();
      visualIndexRef.current = clamped;
      setVisualIndex((prev) => (prev === clamped ? prev : clamped));
      setSettledIndex((prev) => (prev === clamped ? prev : clamped));

      if (clamped !== lastAnnouncedIndexRef.current) {
        lastAnnouncedIndexRef.current = clamped;
        setStatusMessage(`Photo ${clamped + 1} of ${slides.length}`);
      }

      lastReportedIndexRef.current = clamped;
      if (clamped !== propIndexRef.current) {
        onActiveIndexChangeRef.current(clamped);
      }
    },
    [slides.length, cancelPendingTarget]
  );

  const handleScrollSettled = useCallback(() => {
    if (slides.length <= 1) return;
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;

    const pending = pendingTargetRef.current;
    const startLeft = pendingStartScrollLeftRef.current;
    // Ignore a stale scrollend belonging to a prior scroll before the requested scroll has moved.
    if (pending !== null && startLeft !== null) {
      const targetLeft = getSlideOffsetLeft(track, pending);
      if (
        Math.abs(track.scrollLeft - startLeft) <= 1 &&
        Math.abs(track.scrollLeft - targetLeft) > 2
      ) {
        return;
      }
    }

    const computed = findNearestSlideIndex(track, slides.length);
    commitSettledIndex(computed);
  }, [slides.length, commitSettledIndex]);

  // Move focus to the opposite arrow control if the focused arrow becomes disabled.
  useEffect(() => {
    if (slides.length <= 1) return;
    const activeEl = document.activeElement;
    if (safeIndex === 0 && activeEl === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (
      safeIndex === slides.length - 1 &&
      activeEl === nextBtnRef.current
    ) {
      prevBtnRef.current?.focus();
    }
  }, [safeIndex, slides.length]);

  // Reset track when navigating to a different design's slide list.
  useEffect(() => {
    if (lastSlidesKeyRef.current === slidesKey) return;
    lastSlidesKeyRef.current = slidesKey;
    clearScheduledWork();
    pendingTargetRef.current = null;
    pendingStartScrollLeftRef.current = null;
    prevPropIndexRef.current = clampedPropIndex;
    lastReportedIndexRef.current = clampedPropIndex;
    lastAnnouncedIndexRef.current = clampedPropIndex;
    visualIndexRef.current = clampedPropIndex;
    setVisualIndex(clampedPropIndex);
    setSettledIndex(clampedPropIndex);
    setStatusMessage("");

    const track = trackRef.current;
    if (track && track.clientWidth > 0) {
      track.scrollTo({
        left: getSlideOffsetLeft(track, clampedPropIndex),
        behavior: "instant",
      });
    }
  }, [slidesKey, clampedPropIndex, clearScheduledWork]);

  // Sync scroll position only when activeIndex changes externally (e.g. closing ImageLightbox),
  // NEVER in response to the track's own scroll or dot/arrow clicks.
  useEffect(() => {
    const prevProp = prevPropIndexRef.current;
    prevPropIndexRef.current = clampedPropIndex;
    if (slides.length <= 1) return;
    if (clampedPropIndex === prevProp) return;
    if (clampedPropIndex === lastReportedIndexRef.current) return;

    const track = trackRef.current;
    clearScheduledWork();
    cancelPendingTarget();
    lastReportedIndexRef.current = clampedPropIndex;
    lastAnnouncedIndexRef.current = clampedPropIndex;
    visualIndexRef.current = clampedPropIndex;
    setVisualIndex(clampedPropIndex);
    setSettledIndex(clampedPropIndex);

    if (track && track.clientWidth > 0) {
      const expectedLeft = getSlideOffsetLeft(track, clampedPropIndex);
      if (Math.abs(track.scrollLeft - expectedLeft) > 2) {
        track.scrollTo({ left: expectedLeft, behavior: "instant" });
      }
    }
  }, [clampedPropIndex, slides.length, clearScheduledWork, cancelPendingTarget]);

  // Attach native `scrollend` (with touch-aware debounced fallback where unsupported)
  // and keep scroll position aligned across viewport resizes / orientation changes.
  useEffect(() => {
    if (slides.length <= 1) return;
    const track = trackRef.current;
    if (!track) return;

    const supportsScrollEnd = "onscrollend" in HTMLElement.prototype;

    const scheduleFallbackSettle = () => {
      if (supportsScrollEnd || activeTouchesRef.current > 0) return;
      if (scrollFallbackTimerRef.current !== null) {
        clearTimeout(scrollFallbackTimerRef.current);
      }
      scrollFallbackTimerRef.current = setTimeout(() => {
        scrollFallbackTimerRef.current = null;
        if (activeTouchesRef.current > 0) return;
        handleScrollSettled();
      }, 140);
    };

    const onScroll = () => {
      const startLeft = pendingStartScrollLeftRef.current;
      if (
        pendingTargetRef.current !== null &&
        startLeft !== null &&
        Math.abs(track.scrollLeft - startLeft) > 2 &&
        droppedScrollTimerRef.current !== null
      ) {
        // Scripted smooth scroll genuinely began moving.
        clearTimeout(droppedScrollTimerRef.current);
        droppedScrollTimerRef.current = null;
      }

      if (pendingTargetRef.current === null && scrollRafRef.current === null) {
        scrollRafRef.current = requestAnimationFrame(() => {
          scrollRafRef.current = null;
          if (!track || track.clientWidth <= 0) return;
          if (pendingTargetRef.current !== null) return;
          const nearest = findNearestSlideIndex(track, slides.length);
          if (nearest !== visualIndexRef.current) {
            visualIndexRef.current = nearest;
            setVisualIndex(nearest);
          }
        });
      }

      scheduleFallbackSettle();
    };

    const onScrollEnd = () => {
      handleScrollSettled();
    };

    // Any direct user gesture on the track immediately cancels any scripted pending target
    // so the live counter and dots track the finger instead of freezing at the old target.
    const onUserInterrupt = () => {
      if (pendingTargetRef.current !== null) {
        cancelPendingTarget();
        if (track.clientWidth > 0) {
          const nearest = findNearestSlideIndex(track, slides.length);
          if (nearest !== visualIndexRef.current) {
            visualIndexRef.current = nearest;
            setVisualIndex(nearest);
          }
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      activeTouchesRef.current = e.touches.length;
      onUserInterrupt();
      if (scrollFallbackTimerRef.current !== null) {
        clearTimeout(scrollFallbackTimerRef.current);
        scrollFallbackTimerRef.current = null;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      activeTouchesRef.current = e.touches.length;
      scheduleFallbackSettle();
    };

    track.addEventListener("scroll", onScroll, { passive: true });
    track.addEventListener("touchstart", onTouchStart, { passive: true });
    track.addEventListener("touchend", onTouchEnd, { passive: true });
    track.addEventListener("touchcancel", onTouchEnd, { passive: true });
    track.addEventListener("pointerdown", onUserInterrupt, { passive: true });
    track.addEventListener("wheel", onUserInterrupt, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener("scrollend", onScrollEnd, { passive: true });
    }

    // Ensure initial mount aligns if opened at a non-zero index (e.g. restored state).
    if (!didInitialAlignRef.current) {
      didInitialAlignRef.current = true;
      const initialIndex = propIndexRef.current;
      if (initialIndex > 0 && track.clientWidth > 0) {
        const expected = getSlideOffsetLeft(track, initialIndex);
        if (Math.abs(track.scrollLeft - expected) > 2) {
          track.scrollTo({
            left: expected,
            behavior: "instant",
          });
        }
      }
    }

    let lastWidth = track.clientWidth;
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        const nextWidth = entries[0]?.contentRect.width ?? track.clientWidth;
        if (nextWidth <= 0 || Math.abs(nextWidth - lastWidth) < 1) return;
        lastWidth = nextWidth;
        if (pendingTargetRef.current !== null) return;
        track.scrollTo({
          left: getSlideOffsetLeft(track, visualIndexRef.current),
          behavior: "instant",
        });
      });
      resizeObserver.observe(track);
    }

    return () => {
      track.removeEventListener("scroll", onScroll);
      track.removeEventListener("touchstart", onTouchStart);
      track.removeEventListener("touchend", onTouchEnd);
      track.removeEventListener("touchcancel", onTouchEnd);
      track.removeEventListener("pointerdown", onUserInterrupt);
      track.removeEventListener("wheel", onUserInterrupt);
      if (supportsScrollEnd) {
        track.removeEventListener("scrollend", onScrollEnd);
      }
      activeTouchesRef.current = 0;
      resizeObserver?.disconnect();
      clearScheduledWork();
    };
  }, [slides.length, handleScrollSettled, clearScheduledWork, cancelPendingTarget]);

  const scrollToSlide = useCallback(
    (index: number, behavior?: ScrollBehavior) => {
      if (slides.length <= 1) return;
      const clamped = Math.min(Math.max(0, index), slides.length - 1);
      const track = trackRef.current;
      const resolvedBehavior: ScrollBehavior =
        behavior ?? (prefersReducedMotion() ? "instant" : "smooth");

      if (!track || track.clientWidth <= 0) {
        commitSettledIndex(clamped);
        return;
      }

      const targetLeft = getSlideOffsetLeft(track, clamped);
      if (Math.abs(track.scrollLeft - targetLeft) <= 1) {
        commitSettledIndex(clamped);
        return;
      }

      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (droppedScrollTimerRef.current !== null) {
        clearTimeout(droppedScrollTimerRef.current);
        droppedScrollTimerRef.current = null;
      }

      const seq = ++pendingScrollSeqRef.current;
      const startLeft = track.scrollLeft;
      pendingTargetRef.current = clamped;
      pendingStartScrollLeftRef.current = startLeft;
      visualIndexRef.current = clamped;
      setVisualIndex(clamped);

      track.scrollTo({
        left: targetLeft,
        behavior: resolvedBehavior,
      });

      if (resolvedBehavior === "instant") {
        commitSettledIndex(clamped);
        return;
      }

      // Safety release if the browser drops or ignores a smooth scroll before it ever moves.
      droppedScrollTimerRef.current = setTimeout(() => {
        droppedScrollTimerRef.current = null;
        if (pendingScrollSeqRef.current !== seq) return;
        const currentTrack = trackRef.current;
        if (!currentTrack || currentTrack.clientWidth <= 0) return;
        if (
          Math.abs(currentTrack.scrollLeft - startLeft) <= 1 &&
          Math.abs(currentTrack.scrollLeft - getSlideOffsetLeft(currentTrack, clamped)) > 2
        ) {
          commitSettledIndex(findNearestSlideIndex(currentTrack, slides.length));
        }
      }, 320);
    },
    [slides.length, commitSettledIndex]
  );

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (slides.length <= 1) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select")) {
      return;
    }
    const base = pendingTargetRef.current ?? visualIndexRef.current;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollToSlide(base - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollToSlide(base + 1);
    }
  }

  const maxHeightVarClass =
    "[--design-max-h:50dvh] lg:[--design-max-h:74dvh]";

  if (!primary) {
    return (
      <div
        className={`relative flex min-w-0 items-center justify-center bg-secondary/35 p-3 sm:p-5 lg:p-6 ${maxHeightVarClass}`}
      >
        <div className="flex aspect-[4/3] w-full max-w-md items-center justify-center rounded-xl bg-gradient-to-br from-[#efefef] to-[#e3e1dc] p-6 text-center text-sm text-muted-foreground shadow-soft">
          Preview unavailable
        </div>
      </div>
    );
  }

  // Single-slide mode: clean V1 progressive thumb-to-HD stage with zoom icon
  if (slides.length === 1) {
    const ratio = primary.width / Math.max(1, primary.height);
    const imageBoxStyle: CSSProperties = {
      aspectRatio: `${primary.width} / ${primary.height}`,
      width: `min(100%, calc(var(--design-max-h) * ${ratio}))`,
    };

    return (
      <div
        className={`relative flex min-w-0 items-center justify-center bg-secondary/35 p-3 sm:p-5 lg:p-6 ${maxHeightVarClass}`}
      >
        <button
          type="button"
          onPointerDown={() => onPreloadLightbox?.()}
          onClick={() => onOpenLightbox(0)}
          aria-label={`View ${designTitle} full screen`}
          className="group/stage relative block cursor-zoom-in overflow-hidden rounded-xl bg-muted text-left shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          style={imageBoxStyle}
        >
          <img
            src={primary.thumbUrl}
            alt={altText}
            width={primary.width}
            height={primary.height}
            decoding="async"
            className="h-full w-full object-cover"
          />
          {!singleHdError && (
            <img
              key={primary.hdUrl}
              ref={singleHdRef}
              src={primary.hdUrl}
              alt=""
              aria-hidden="true"
              width={primary.width}
              height={primary.height}
              decoding="async"
              onLoad={() => setSingleHdLoaded(true)}
              onError={() => setSingleHdError(true)}
              className={`absolute inset-0 h-full w-full object-cover ${
                singleHdInstant ? "" : "transition-opacity duration-300 motion-reduce:transition-none"
              } ${singleHdLoaded ? "opacity-100" : "opacity-0"}`}
            />
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex size-8 items-center justify-center rounded-full bg-black/65 text-white opacity-90 shadow-2xs transition group-hover/stage:scale-105 group-hover/stage:opacity-100 sm:opacity-0 sm:group-hover/stage:opacity-100 sm:group-focus-visible/stage:opacity-100"
          >
            <Maximize2 className="size-3.5" />
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/[0.06]"
          />
        </button>
      </div>
    );
  }

  // Multi-slide mode: native CSS scroll-snap carousel.
  // `touch-auto` keeps vertical page scrolling natural; `overscroll-x-contain` keeps horizontal edges contained.
  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={`${designTitle} photo gallery (${slides.length} photos)`}
      className={`flex min-w-0 flex-col justify-center gap-3 bg-secondary/35 p-3 sm:p-5 lg:p-6 ${maxHeightVarClass}`}
      onKeyDown={handleKeyDown}
    >
      <div className="relative h-[var(--design-max-h)] w-full overflow-hidden rounded-xl border border-border/60 bg-muted/50 shadow-soft">
        <div
          ref={trackRef}
          tabIndex={0}
          role="group"
          aria-label="Slides"
          className="no-scrollbar relative flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
        >
          {slides.map((slide, index) => {
            const isNearSettled = Math.abs(index - settledIndex) <= 1;
            const eagerThumb = index <= 1 || Math.abs(index - safeIndex) <= 1;
            return (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${slides.length}`}
                className="relative h-full w-full shrink-0 snap-center snap-always"
              >
                <button
                  type="button"
                  onPointerDown={() => onPreloadLightbox?.()}
                  onClick={() => onOpenLightbox(index)}
                  aria-label={`View photo ${index + 1} of ${slides.length} full screen`}
                  className="group/stage relative block h-full w-full cursor-zoom-in touch-manipulation overflow-hidden bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                >
                  <SlideImage
                    slide={slide}
                    alt={`${altText} — photo ${index + 1} of ${slides.length}`}
                    loadHd={isNearSettled}
                    eager={eagerThumb}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {/* Counter pill (visual indicator; sr-only status announces settled changes) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/68 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white"
        >
          {safeIndex + 1} / {slides.length}
        </span>

        {/* Zoom hint */}
        <button
          type="button"
          onPointerDown={() => onPreloadLightbox?.()}
          onClick={() => onOpenLightbox(visualIndexRef.current)}
          aria-label="Open full-screen viewer"
          className="absolute right-2.5 bottom-2.5 z-10 inline-flex size-8 touch-manipulation items-center justify-center rounded-full bg-black/65 text-white opacity-95 shadow-2xs transition hover:bg-black/80"
        >
          <Maximize2 className="size-3.5" />
        </button>

        {/* Desktop Prev / Next Arrows */}
        <button
          ref={prevBtnRef}
          type="button"
          onClick={() =>
            scrollToSlide((pendingTargetRef.current ?? visualIndexRef.current) - 1)
          }
          disabled={safeIndex === 0}
          aria-label="Previous photo"
          className="absolute top-1/2 left-2.5 z-10 hidden size-9 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-soft transition hover:bg-card disabled:pointer-events-none disabled:opacity-0 sm:inline-flex"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          ref={nextBtnRef}
          type="button"
          onClick={() =>
            scrollToSlide((pendingTargetRef.current ?? visualIndexRef.current) + 1)
          }
          disabled={safeIndex === slides.length - 1}
          aria-label="Next photo"
          className="absolute top-1/2 right-2.5 z-10 hidden size-9 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-soft transition hover:bg-card disabled:pointer-events-none disabled:opacity-0 sm:inline-flex"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {/* Visually hidden polite status region for settled slide changes */}
      <p className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </p>

      {/* Mobile Dots (24px+ touch targets with unchanged compact pill visuals) */}
      <nav
        aria-label="Choose a photo"
        className="flex items-center justify-center gap-0.5 sm:hidden"
      >
        {slides.map((slide, index) => {
          const active = index === safeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => scrollToSlide(index)}
              aria-label={`Show photo ${index + 1}`}
              aria-current={active ? "true" : undefined}
              className="inline-flex min-h-6 min-w-6 touch-manipulation items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <span
                aria-hidden="true"
                className={`block h-1.5 rounded-full transition-all duration-200 ${
                  active ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/35"
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* Desktop Clickable w_480 Thumbnail Strip */}
      <div className="no-scrollbar hidden items-center gap-2 overflow-x-auto pb-0.5 sm:flex">
        {slides.map((slide, index) => {
          const active = index === safeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => scrollToSlide(index)}
              aria-label={`View photo ${index + 1} of ${slides.length}`}
              aria-current={active ? "true" : undefined}
              className={`relative size-14 shrink-0 touch-manipulation overflow-hidden rounded-lg border-2 bg-muted transition ${
                active
                  ? "border-primary ring-2 ring-primary/20"
                  : "border-transparent opacity-70 hover:opacity-100"
              }`}
            >
              <img
                src={slide.thumbUrl}
                alt={`Thumbnail ${index + 1}`}
                width={56}
                height={56}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
