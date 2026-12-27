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
  altText: string;
  designTitle: string;
  mode: "modal" | "page";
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
  const [hdLoaded, setHdLoaded] = useState(false);
  const [hdError, setHdError] = useState(false);
  const hdRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setHdError(false);
    const img = hdRef.current;
    if (loadHd && img && img.complete && img.naturalWidth > 0) {
      setHdLoaded(true);
    } else if (!loadHd) {
      setHdLoaded(false);
    }
  }, [loadHd, slide.hdUrl]);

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
      {loadHd && !hdError && (
        <img
          key={slide.hdUrl}
          ref={hdRef}
          src={slide.hdUrl}
          alt={alt}
          width={slide.width}
          height={slide.height}
          decoding="async"
          draggable={false}
          onLoad={() => setHdLoaded(true)}
          onError={() => setHdError(true)}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 select-none ${
            hdLoaded ? "opacity-100" : "opacity-0"
          }`}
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
  altText,
  designTitle,
  mode,
}: DesignImageCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const ignoreScrollRef = useRef(false);
  const scrollResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [singleHdLoaded, setSingleHdLoaded] = useState(false);
  const [singleHdError, setSingleHdError] = useState(false);
  const singleHdRef = useRef<HTMLImageElement>(null);

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, slides.length - 1));
  const primary = slides[0] ?? null;

  useEffect(() => {
    setSingleHdLoaded(false);
    setSingleHdError(false);
  }, [primary?.hdUrl]);

  useEffect(() => {
    const img = singleHdRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setSingleHdLoaded(true);
    }
  }, [primary?.hdUrl]);

  useEffect(() => {
    return () => {
      if (scrollResetTimerRef.current) clearTimeout(scrollResetTimerRef.current);
    };
  }, []);

  const scrollToSlide = useCallback(
    (index: number, behavior: ScrollBehavior = "smooth") => {
      const clamped = Math.min(Math.max(0, index), Math.max(0, slides.length - 1));
      const track = trackRef.current;
      if (track && track.clientWidth > 0) {
        ignoreScrollRef.current = true;
        if (scrollResetTimerRef.current) clearTimeout(scrollResetTimerRef.current);
        track.scrollTo({
          left: clamped * track.clientWidth,
          behavior,
        });
        scrollResetTimerRef.current = setTimeout(() => {
          ignoreScrollRef.current = false;
        }, 400);
      }
      if (clamped !== activeIndex) {
        onActiveIndexChange(clamped);
      }
    },
    [slides.length, activeIndex, onActiveIndexChange]
  );

  // Sync scroll position if activeIndex changes externally (e.g. closing ImageLightbox).
  useEffect(() => {
    if (slides.length <= 1) return;
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const expectedLeft = safeIndex * track.clientWidth;
    if (Math.abs(track.scrollLeft - expectedLeft) > 8) {
      ignoreScrollRef.current = true;
      if (scrollResetTimerRef.current) clearTimeout(scrollResetTimerRef.current);
      track.scrollTo({ left: expectedLeft, behavior: "auto" });
      scrollResetTimerRef.current = setTimeout(() => {
        ignoreScrollRef.current = false;
      }, 150);
    }
  }, [safeIndex, slides.length]);

  function handleTrackScroll() {
    if (ignoreScrollRef.current) return;
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const computed = Math.round(track.scrollLeft / track.clientWidth);
    const clamped = Math.min(Math.max(0, computed), slides.length - 1);
    if (clamped !== activeIndex) {
      onActiveIndexChange(clamped);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (slides.length <= 1) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollToSlide(safeIndex - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollToSlide(safeIndex + 1);
    }
  }

  const maxHeightVarClass =
    mode === "modal"
      ? "[--design-max-h:42dvh] lg:[--design-max-h:66dvh]"
      : "[--design-max-h:50dvh] lg:[--design-max-h:74dvh]";

  if (!primary) {
    return (
      <div
        data-modal-dismiss-zone="true"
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
        data-modal-dismiss-zone="true"
        className={`relative flex min-w-0 items-center justify-center bg-secondary/35 p-3 sm:p-5 lg:p-6 ${maxHeightVarClass}`}
      >
        <button
          type="button"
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
              alt={altText}
              width={primary.width}
              height={primary.height}
              decoding="async"
              onLoad={() => setSingleHdLoaded(true)}
              onError={() => setSingleHdError(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                singleHdLoaded ? "opacity-100" : "opacity-0"
              }`}
            />
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-85 shadow-2xs backdrop-blur-xs transition group-hover/stage:scale-105 group-hover/stage:opacity-100 sm:opacity-0 sm:group-hover/stage:opacity-100 sm:group-focus-visible/stage:opacity-100"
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

  // Multi-slide mode: Amazon/Flipkart-style native CSS scroll-snap carousel
  // Uses `touch-auto` so vertical scrolling works when swiping from the photo on mobile.
  return (
    <div
      data-modal-dismiss-zone="true"
      className={`flex min-w-0 flex-col justify-center gap-3 bg-secondary/35 p-3 sm:p-5 lg:p-6 ${maxHeightVarClass}`}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      aria-label={`${designTitle} photo gallery (${slides.length} photos)`}
    >
      <div className="relative h-[var(--design-max-h)] w-full overflow-hidden rounded-xl border border-border/60 bg-muted/50 shadow-soft">
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto touch-auto"
        >
          {slides.map((slide, index) => {
            const isNearActive = Math.abs(index - safeIndex) <= 1;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => onOpenLightbox(index)}
                aria-label={`View photo ${index + 1} of ${slides.length} full screen`}
                className="group/stage relative h-full w-full shrink-0 snap-center snap-always cursor-zoom-in overflow-hidden bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
              >
                <SlideImage
                  slide={slide}
                  alt={`${altText} — photo ${index + 1} of ${slides.length}`}
                  loadHd={isNearActive}
                  eager={index === 0}
                />
              </button>
            );
          })}
        </div>

        {/* Counter pill */}
        <span
          aria-live="polite"
          className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs"
        >
          {safeIndex + 1} / {slides.length}
        </span>

        {/* Zoom hint */}
        <button
          type="button"
          onClick={() => onOpenLightbox(safeIndex)}
          aria-label="Open full-screen viewer"
          className="absolute right-2.5 bottom-2.5 z-10 inline-flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-90 shadow-2xs backdrop-blur-xs transition hover:bg-black/75"
        >
          <Maximize2 className="size-3.5" />
        </button>

        {/* Desktop Prev / Next Arrows */}
        <button
          type="button"
          onClick={() => scrollToSlide(safeIndex - 1)}
          disabled={safeIndex === 0}
          aria-label="Previous photo"
          className="absolute top-1/2 left-2.5 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground shadow-soft backdrop-blur-xs transition hover:bg-card disabled:pointer-events-none disabled:opacity-0 sm:inline-flex"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollToSlide(safeIndex + 1)}
          disabled={safeIndex === slides.length - 1}
          aria-label="Next photo"
          className="absolute top-1/2 right-2.5 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground shadow-soft backdrop-blur-xs transition hover:bg-card disabled:pointer-events-none disabled:opacity-0 sm:inline-flex"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {/* Mobile Dots */}
      <div className="flex items-center justify-center gap-1.5 sm:hidden">
        {slides.map((slide, index) => {
          const active = index === safeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => scrollToSlide(index)}
              aria-label={`Show photo ${index + 1}`}
              aria-current={active ? "true" : undefined}
              className={`h-1.5 rounded-full transition-all ${
                active ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/35"
              }`}
            />
          );
        })}
      </div>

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
              className={`relative size-14 shrink-0 overflow-hidden rounded-lg border-2 bg-muted transition ${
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
