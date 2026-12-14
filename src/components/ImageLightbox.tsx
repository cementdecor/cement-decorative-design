"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

interface ImageLightboxProps {
  open: boolean;
  src: string | null;
  fallbackSrc?: string | null;
  alt: string;
  width: number;
  height: number;
  title?: string;
  onClose: () => void;
}

export function ImageLightbox({
  open,
  src,
  fallbackSrc,
  alt,
  width,
  height,
  title,
  onClose,
}: ImageLightboxProps) {
  const [mounted, setMounted] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setUseFallback(false);
  }, [src, open]);

  useEffect(() => {
    if (!open) return;

    const lockToken = Symbol("ImageLightbox");
    const releaseScrollLock = acquireBackgroundScrollLock(lockToken);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      releaseScrollLock();
    };
  }, [open, onClose]);

  const activeSrc = useFallback ? (fallbackSrc ?? src) : (src ?? fallbackSrc);

  if (!open || !mounted || !activeSrc) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ? `${title} full-screen preview` : "Full-screen design preview"}
      data-lightbox="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center overscroll-none bg-black/90 p-3 backdrop-blur-xs sm:p-6"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close full-screen image"
        className="absolute top-3 right-3 z-10 inline-flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-soft backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:top-5 sm:right-5"
      >
        <X className="size-5" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90dvh] max-w-[94vw] items-center justify-center"
      >
        <img
          src={activeSrc}
          alt={alt}
          width={width}
          height={height}
          decoding="async"
          onError={() => {
            if (!useFallback && fallbackSrc && fallbackSrc !== activeSrc) {
              setUseFallback(true);
            }
          }}
          className="max-h-[90dvh] max-w-[94vw] w-auto h-auto rounded-lg object-contain shadow-2xl select-none"
        />
      </div>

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
