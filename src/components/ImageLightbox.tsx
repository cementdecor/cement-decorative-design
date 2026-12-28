"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { DesignSlide } from "@/lib/feed";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

interface ImageLightboxProps {
  open: boolean;
  /** Optional multi-slide list. Falls back to single `src` when omitted. */
  slides?: DesignSlide[];
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  src?: string | null;
  fallbackSrc?: string | null;
  alt: string;
  width?: number;
  height?: number;
  title?: string;
  onClose: () => void;
}

function LightboxSlideImage({
  src,
  fallbackSrc,
  alt,
  width,
  height,
  loadHd,
}: {
  src: string;
  fallbackSrc?: string | null;
  alt: string;
  width: number;
  height: number;
  loadHd: boolean;
}) {
  const [useFallback, setUseFallback] = useState(false);
  const [hdLoaded, setHdLoaded] = useState(false);
  const hdRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setUseFallback(false);
    const img = hdRef.current;
    if (loadHd && img && img.complete && img.naturalWidth > 0) {
      setHdLoaded(true);
    } else if (!loadHd) {
      setHdLoaded(false);
    }
  }, [src, loadHd]);

  const baseSrc = fallbackSrc || src;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative flex max-h-[88dvh] max-w-[94vw] items-center justify-center"
    >
      <img
        src={useFallback ? baseSrc : fallbackSrc || src}
        alt={alt}
        width={width}
        height={height}
        decoding="async"
        draggable={false}
        className="max-h-[88dvh] max-w-[94vw] h-auto w-auto rounded-lg object-contain shadow-2xl select-none"
      />
      {loadHd && !useFallback && src !== (fallbackSrc || "") && (
        <img
          key={src}
          ref={hdRef}
          src={src}
          alt={alt}
          width={width}
          height={height}
          decoding="async"
          draggable={false}
          onLoad={() => setHdLoaded(true)}
          onError={() => setUseFallback(true)}
          className={`absolute inset-0 max-h-[88dvh] max-w-[94vw] h-full w-full rounded-lg object-contain transition-opacity duration-200 select-none ${
            hdLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}

export function ImageLightbox({
  open,
  slides,
  initialIndex = 0,
  onIndexChange,
  src,
  fallbackSrc,
  alt,
  width = 1200,
  height = 900,
  title,
  onClose,
}: ImageLightboxProps) {
  const [mounted, setMounted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const trackRef = useRef<HTMLDivElement>(null);
  const ignoreScrollRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  const initialIndexRef = useRef(initialIndex);
  initialIndexRef.current = initialIndex;
  const wasOpenRef = useRef(false);

  const resolvedSlides = useMemo(() => {
    if (slides && slides.length > 0) return slides;
    const primarySrc = src ?? fallbackSrc;
    if (!primarySrc) return [];
    return [
      {
        id: "single",
        cloudinaryPublicId: "",
        thumbUrl: fallbackSrc ?? primarySrc,
        hdUrl: primarySrc,
        width,
        height,
        sortOrder: 0,
      },
    ];
  }, [slides, src, fallbackSrc, width, height]);

  const total = resolvedSlides.length;

  useEffect(() => {
    setMounted(true);
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const clamped = Math.min(
      Math.max(0, initialIndexRef.current),
      Math.max(0, total - 1)
    );
    setActiveIndex(clamped);

    const frame = requestAnimationFrame(() => {
      const track = trackRef.current;
      if (track && track.clientWidth > 0 && total > 1) {
        ignoreScrollRef.current = true;
        track.scrollTo({ left: clamped * track.clientWidth, behavior: "auto" });
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = setTimeout(() => {
          ignoreScrollRef.current = false;
        }, 120);
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [open, total]);

  const goToSlide = useCallback(
    (index: number) => {
      const clamped = Math.min(Math.max(0, index), Math.max(0, total - 1));
      setActiveIndex(clamped);
      onIndexChangeRef.current?.(clamped);
      const track = trackRef.current;
      if (track && track.clientWidth > 0) {
        ignoreScrollRef.current = true;
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        track.scrollTo({ left: clamped * track.clientWidth, behavior: "smooth" });
        scrollTimerRef.current = setTimeout(() => {
          ignoreScrollRef.current = false;
        }, 380);
      }
    },
    [total]
  );

  const handleClose = useCallback(() => {
    onIndexChangeRef.current?.(activeIndex);
    onClose();
  }, [activeIndex, onClose]);

  useEffect(() => {
    if (!open) return;

    const lockToken = Symbol("ImageLightbox");
    const releaseScrollLock = acquireBackgroundScrollLock(lockToken);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleClose();
      } else if (total > 1 && e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        goToSlide(activeIndex - 1);
      } else if (total > 1 && e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        goToSlide(activeIndex + 1);
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      releaseScrollLock();
    };
  }, [open, handleClose, goToSlide, activeIndex, total]);

  function handleTrackScroll() {
    if (ignoreScrollRef.current) return;
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const computed = Math.round(track.scrollLeft / track.clientWidth);
    const clamped = Math.min(Math.max(0, computed), total - 1);
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
      onIndexChangeRef.current?.(clamped);
    }
  }

  if (!open || !mounted || total === 0) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        title ? `${title} full-screen preview` : "Full-screen design preview"
      }
      data-lightbox="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        handleClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center overscroll-none bg-black/92 backdrop-blur-xs"
    >
      {/* Top Counter Pill */}
      {total > 1 && (
        <span
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute top-3.5 left-4 z-20 rounded-full border border-white/15 bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm sm:top-5 sm:left-5"
        >
          {activeIndex + 1} / {total}
        </span>
      )}

      {/* Close Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleClose();
        }}
        aria-label="Close full-screen image"
        className="absolute top-3 right-3 z-20 inline-flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-soft backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:top-5 sm:right-5"
      >
        <X className="size-5" />
      </button>

      {total === 1 ? (
        <div className="flex h-full w-full items-center justify-center p-3 sm:p-6">
          <LightboxSlideImage
            src={resolvedSlides[0].hdUrl}
            fallbackSrc={resolvedSlides[0].thumbUrl}
            alt={alt}
            width={resolvedSlides[0].width}
            height={resolvedSlides[0].height}
            loadHd
          />
        </div>
      ) : (
        <>
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto touch-auto"
          >
            {resolvedSlides.map((slide, index) => (
              <div
                key={slide.id}
                className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center p-3 sm:p-8"
              >
                <LightboxSlideImage
                  src={slide.hdUrl}
                  fallbackSrc={slide.thumbUrl}
                  alt={`${alt} — photo ${index + 1} of ${total}`}
                  width={slide.width}
                  height={slide.height}
                  loadHd={Math.abs(index - activeIndex) <= 1}
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goToSlide(activeIndex - 1);
            }}
            disabled={activeIndex === 0}
            aria-label="Previous photo"
            className="absolute top-1/2 left-3 z-20 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80 disabled:pointer-events-none disabled:opacity-0 sm:left-5"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goToSlide(activeIndex + 1);
            }}
            disabled={activeIndex === total - 1}
            aria-label="Next photo"
            className="absolute top-1/2 right-3 z-20 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80 disabled:pointer-events-none disabled:opacity-0 sm:right-5"
          >
            <ChevronRight className="size-5" />
          </button>
        </>
      )}

      {title && (
        <p
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute bottom-3 left-1/2 max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium text-white/90 backdrop-blur-sm sm:bottom-5"
        >
          {title}
        </p>
      )}
    </div>,
    document.body
  );
}
