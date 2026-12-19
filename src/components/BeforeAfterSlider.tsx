"use client";

import Link from "next/link";
import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ArrowRight, ChevronsLeftRight } from "lucide-react";
import type { BeforeAfterShowcase } from "@/lib/feed";

interface BeforeAfterSliderProps {
  showcase: BeforeAfterShowcase | null;
}

function clampPercentage(value: number): number {
  return Math.min(100, Math.max(0, value));
}

export function BeforeAfterSlider({ showcase }: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50);
  const [dragging, setDragging] = useState(false);
  const compareRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const nextPct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(clampPercentage(nextPct));
  }, []);

  if (!showcase || !showcase.beforeUrl || !showcase.afterUrl) {
    return null;
  }

  const rawRatio = showcase.afterWidth / Math.max(1, showcase.afterHeight);
  const aspectRatio = Math.min(1.78, Math.max(0.75, rawRatio));
  const maxWidthClass =
    aspectRatio < 0.95
      ? "max-w-md"
      : aspectRatio < 1.15
        ? "max-w-xl"
        : "max-w-3xl";

  const roundedPosition = Math.round(position);

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    activePointerIdRef.current = e.pointerId;
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events that cannot be captured.
    }
    updateFromClientX(e.clientX);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (
      activePointerIdRef.current !== null &&
      e.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    updateFromClientX(e.clientX);
  }

  function handlePointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (
      activePointerIdRef.current !== null &&
      e.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    activePointerIdRef.current = null;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released.
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 10 : 5;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPosition((prev) => clampPercentage(prev - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPosition((prev) => clampPercentage(prev + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setPosition(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setPosition(100);
    }
  }

  const afterLabel = showcase.afterTitle || showcase.afterCategoryName;

  return (
    <section
      id="beforeAfterSection"
      aria-labelledby="before-after-heading"
      className="scroll-mt-32 md:scroll-mt-24"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Transformation
          </p>
          <h2
            id="before-after-heading"
            className="mt-1 font-display text-2xl font-semibold text-foreground sm:text-3xl"
          >
            Before &amp; After
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Drag the divider or use arrow keys to compare the bare structure with the finished hand-carved work.
          </p>
        </div>

        <Link
          href={`/design/${showcase.afterImageId}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
        >
          <span>View finished design</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      <div className={`mx-auto w-full ${maxWidthClass}`}>
        <div
          ref={compareRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={() => {
            activePointerIdRef.current = null;
            setDragging(false);
          }}
          style={{ aspectRatio: String(aspectRatio) }}
          className="relative w-full cursor-ew-resize touch-pan-y overflow-hidden rounded-2xl border border-border bg-muted shadow-soft select-none"
        >
          {/* Underlying Before Image (visible on left 0..position%) */}
          <img
            src={showcase.beforeUrl}
            alt="Raw site surface before decorative cement work"
            width={showcase.beforeWidth}
            height={showcase.beforeHeight}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover select-none"
          />

          {/* Clipped After Image (visible on right position%..100%) */}
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 0 0 ${position}%)` }}
          >
            <img
              src={showcase.afterUrl}
              alt={
                showcase.afterTitle
                  ? `${showcase.afterTitle} — finished decorative cement work`
                  : "Finished decorative cement work"
              }
              width={showcase.afterWidth}
              height={showcase.afterHeight}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="pointer-events-none h-full w-full object-cover select-none"
            />
          </div>

          {/* Corner Tags */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-3 left-3 rounded-full bg-scrim px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-on-scrim backdrop-blur-xs transition-opacity duration-150 ${
              position < 10 ? "opacity-0" : "opacity-100"
            }`}
          >
            Before
          </span>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-3 right-3 rounded-full bg-scrim px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-on-scrim backdrop-blur-xs transition-opacity duration-150 ${
              position > 90 ? "opacity-0" : "opacity-100"
            }`}
          >
            After
          </span>

          {/* Subtle Inner Border */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/[0.06]"
          />

          {/* Divider Line + Accessible Slider Handle */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Compare before and after cement work"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedPosition}
            aria-valuetext={`${roundedPosition}% before, ${100 - roundedPosition}% after`}
            onKeyDown={handleKeyDown}
            style={{ left: `${position}%` }}
            className="group/handle absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.4)] focus:outline-none"
          >
            <span
              className={`absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-soft transition-transform sm:size-11 ${
                dragging ? "scale-105" : "group-hover/handle:scale-105"
              } group-focus-visible/handle:ring-3 group-focus-visible/handle:ring-ring`}
            >
              <ChevronsLeftRight className="size-4" aria-hidden="true" />
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
          <span>
            Showing {roundedPosition}% before · {100 - roundedPosition}% after
          </span>
          <span className="truncate font-medium text-foreground">
            {afterLabel}
          </span>
        </div>
      </div>
    </section>
  );
}
