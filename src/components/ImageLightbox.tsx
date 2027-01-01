"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import type { DesignSlide } from "@/lib/feed";

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_BUTTON_FACTOR = 1.3;
const DOUBLE_CLICK_ZOOM = 2.25;
const WHEEL_SENSITIVITY = 0.0022;
const PINCH_WHEEL_SENSITIVITY = 0.01;
const MAX_WHEEL_STEP_LOG = 0.45;
const KEY_PAN_STEP_PX = 80;
const SLIDE_GAP_PX = 16;
const SLIDE_SWIPE_THRESHOLD_PX = 56;
const SLIDE_SWIPE_THRESHOLD_RATIO = 0.18;
const SLIDE_FLICK_MIN_PX = 24;
const SLIDE_FLICK_VELOCITY = 0.35;
const SLIDE_SWIPE_LOCK_PX = 8;
const SLIDE_TRANSITION_MS = 220;
const SLIDE_TRANSITION_FALLBACK_MS = 280;
const TAP_SLOP_PX = 6;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface ViewState {
  scale: number;
  x: number;
  y: number;
}

interface Size {
  width: number;
  height: number;
}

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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeFitSize(
  stage: Size,
  intrinsicWidth: number,
  intrinsicHeight: number
): Size {
  const safeW = Math.max(1, intrinsicWidth);
  const safeH = Math.max(1, intrinsicHeight);
  const aspect = safeW / safeH;
  const pad = Math.min(stage.width, stage.height) < 520 ? 10 : 24;
  const availW = Math.max(1, stage.width - pad * 2);
  const availH = Math.max(1, stage.height - pad * 2);

  if (availW / availH > aspect) {
    return { width: availH * aspect, height: availH };
  }
  return { width: availW, height: availW / aspect };
}

function clampView(view: ViewState, stage: Size, base: Size): ViewState {
  const scale = clamp(view.scale, MIN_ZOOM, MAX_ZOOM);
  const normalizedScale = scale < 1.02 ? MIN_ZOOM : scale;
  if (normalizedScale === MIN_ZOOM) {
    return { scale: MIN_ZOOM, x: 0, y: 0 };
  }
  const maxTx = Math.max(0, (base.width * normalizedScale - stage.width) / 2);
  const maxTy = Math.max(0, (base.height * normalizedScale - stage.height) / 2);
  return {
    scale: normalizedScale,
    x: clamp(view.x, -maxTx, maxTx),
    y: clamp(view.y, -maxTy, maxTy),
  };
}

function normalizeWheelDeltaY(e: WheelEvent, stageHeight: number): number {
  if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return e.deltaY * 16;
  }
  if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return e.deltaY * Math.max(stageHeight, 400);
  }
  return e.deltaY;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getSlideKey(slide: DesignSlide): string {
  return `${slide.id}:${slide.hdUrl}`;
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const frameRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevBtnRef = useRef<HTMLButtonElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const hdImgRefs = useRef<Map<string, HTMLImageElement>>(new Map());

  const resolvedSlides = useMemo<DesignSlide[]>(() => {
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
  const clampedInitialIndex = clamp(initialIndex, 0, Math.max(0, total - 1));

  const [activeIndex, setActiveIndex] = useState(clampedInitialIndex);
  const [prevOpen, setPrevOpen] = useState(open);
  const [stageSize, setStageSize] = useState<Size>({ width: 0, height: 0 });
  const [naturalSizes, setNaturalSizes] = useState<Record<string, Size>>({});
  const [loadedHdKeys, setLoadedHdKeys] = useState<Record<string, true>>({});
  const [instantHdKeys, setInstantHdKeys] = useState<Record<string, true>>({});
  const [failedHdKeys, setFailedHdKeys] = useState<Record<string, true>>({});
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isDragging, setIsDragging] = useState(false);

  // Sync activeIndex before paint on closed -> open (React-idiomatic derived state adjustment)
  // so the first frame inside <dialog> is ALWAYS initialIndex (never flashes the old slide).
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setActiveIndex(clampedInitialIndex);
      setZoomPercent(100);
      setIsDragging(false);
    }
  }

  const stripXRef = useRef(0);
  const stripTransitionRef = useRef<{
    targetIndex: number;
    seq: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const stripSeqRef = useRef(0);
  const resetStripOnCommitRef = useRef(false);

  const viewRef = useRef<ViewState>({ scale: MIN_ZOOM, x: 0, y: 0 });
  const stageSizeRef = useRef<Size>({ width: 0, height: 0 });
  const baseSizeRef = useRef<Size>({ width: 0, height: 0 });
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  const wasOpenRef = useRef(false);
  const isClosingFromPropRef = useRef(false);

  // Active gesture state kept in refs for lag-free 60/120Hz updates.
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    view: ViewState;
  } | null>(null);
  const swipeStartRef = useRef<{
    clientX: number;
    clientY: number;
    startedOutsideImage: boolean;
    horizontalLocked: boolean;
    lastX: number;
    lastTime: number;
    velocityX: number;
  } | null>(null);
  const gestureMovedRef = useRef(false);
  const didMultiTouchRef = useRef(false);

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, total - 1));
  const activeSlide = resolvedSlides[safeIndex] ?? null;
  const activeSlideKey = activeSlide ? getSlideKey(activeSlide) : "";

  const activeNatural = activeSlide
    ? (naturalSizes[activeSlideKey] ?? {
        width: Math.max(1, activeSlide.width || width),
        height: Math.max(1, activeSlide.height || height),
      })
    : { width: 1, height: 1 };

  const baseSize = useMemo<Size>(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) {
      return { width: 0, height: 0 };
    }
    return computeFitSize(stageSize, activeNatural.width, activeNatural.height);
  }, [stageSize, activeNatural.width, activeNatural.height]);

  const stepPx =
    stageSize.width > 0 ? stageSize.width + SLIDE_GAP_PX : 0;

  stageSizeRef.current = stageSize;
  baseSizeRef.current = baseSize;

  const setStripTransform = useCallback((x: number, animate: boolean) => {
    stripXRef.current = x;
    const strip = stripRef.current;
    if (!strip) return;
    const shouldAnimate = animate && !prefersReducedMotion();
    strip.style.transition = shouldAnimate
      ? `transform ${SLIDE_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : "none";
    strip.style.transform = `translate3d(${x}px, 0px, 0px)`;
  }, []);

  const clearStripTransition = useCallback(() => {
    if (stripTransitionRef.current) {
      clearTimeout(stripTransitionRef.current.timer);
      stripTransitionRef.current = null;
    }
    stripSeqRef.current += 1;
  }, []);

  const getActiveFrame = useCallback((): HTMLDivElement | null => {
    const slide = resolvedSlides[Math.min(Math.max(0, activeIndexRef.current), Math.max(0, total - 1))];
    if (!slide) return null;
    return frameRefs.current.get(getSlideKey(slide)) ?? null;
  }, [resolvedSlides, total]);

  const commitView = useCallback((next: ViewState, animate = false) => {
    const clamped =
      stageSizeRef.current.width > 0 && baseSizeRef.current.width > 0
        ? clampView(next, stageSizeRef.current, baseSizeRef.current)
        : {
            scale:
              clamp(next.scale, MIN_ZOOM, MAX_ZOOM) < 1.02
                ? MIN_ZOOM
                : clamp(next.scale, MIN_ZOOM, MAX_ZOOM),
            x: 0,
            y: 0,
          };
    viewRef.current = clamped;

    const frame = getActiveFrame();
    if (frame) {
      const shouldAnimate = animate && !prefersReducedMotion();
      frame.style.transition = shouldAnimate
        ? "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none";
      frame.style.transform =
        clamped.scale === MIN_ZOOM && clamped.x === 0 && clamped.y === 0
          ? "translate3d(0px, 0px, 0px) scale(1)"
          : `translate3d(${clamped.x}px, ${clamped.y}px, 0px) scale(${clamped.scale})`;
    }

    const nextPct = Math.round(clamped.scale * 100);
    setZoomPercent((prev) => (prev === nextPct ? prev : nextPct));
  }, [getActiveFrame]);

  const zoomAtPoint = useCallback(
    (
      targetScale: number,
      clientX?: number,
      clientY?: number,
      animate = false
    ) => {
      const stageEl = stageRef.current;
      const current = viewRef.current;
      const clampedScale = clamp(targetScale, MIN_ZOOM, MAX_ZOOM);
      const nextScale = clampedScale < 1.02 ? MIN_ZOOM : clampedScale;

      if (nextScale === MIN_ZOOM) {
        commitView({ scale: MIN_ZOOM, x: 0, y: 0 }, animate);
        return;
      }

      if (!stageEl || clientX === undefined || clientY === undefined) {
        const ratio = nextScale / current.scale;
        commitView(
          {
            scale: nextScale,
            x: current.x * ratio,
            y: current.y * ratio,
          },
          animate
        );
        return;
      }

      const rect = stageEl.getBoundingClientRect();
      const ox = clientX - (rect.left + rect.width / 2);
      const oy = clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / current.scale;
      commitView(
        {
          scale: nextScale,
          x: ox - (ox - current.x) * ratio,
          y: oy - (oy - current.y) * ratio,
        },
        animate
      );
    },
    [commitView]
  );

  const zoomBy = useCallback(
    (factor: number, animate = true) => {
      zoomAtPoint(viewRef.current.scale * factor, undefined, undefined, animate);
    },
    [zoomAtPoint]
  );

  const resetZoom = useCallback(
    (animate = true) => {
      commitView({ scale: MIN_ZOOM, x: 0, y: 0 }, animate);
    },
    [commitView]
  );

  const finalizeSlideSwitch = useCallback(
    (targetIndex: number) => {
      clearStripTransition();
      const clamped = clamp(targetIndex, 0, Math.max(0, total - 1));
      resetStripOnCommitRef.current = true;
      viewRef.current = { scale: MIN_ZOOM, x: 0, y: 0 };
      setZoomPercent((prev) => (prev === 100 ? prev : 100));
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);
    },
    [total, clearStripTransition]
  );

  const goToSlide = useCallback(
    (index: number, options?: { animate?: boolean }) => {
      if (total <= 1) return;
      const clamped = clamp(index, 0, total - 1);
      const currentTransition = stripTransitionRef.current;

      // Rapid clicks/keys build cleanly on top of any in-flight target.
      if (currentTransition !== null) {
        if (clamped === currentTransition.targetIndex) return;
        finalizeSlideSwitch(clamped);
        return;
      }

      const currentIdx = activeIndexRef.current;
      if (clamped === currentIdx) {
        if (stripXRef.current !== 0) {
          setStripTransform(0, true);
        }
        return;
      }

      const delta = clamped - currentIdx;
      const currentStepPx =
        stageSizeRef.current.width > 0
          ? stageSizeRef.current.width + SLIDE_GAP_PX
          : 0;
      const shouldAnimate =
        (options?.animate ?? true) &&
        !prefersReducedMotion() &&
        Math.abs(delta) === 1 &&
        currentStepPx > 0;

      if (!shouldAnimate) {
        finalizeSlideSwitch(clamped);
        return;
      }

      const targetX = -delta * currentStepPx;
      if (Math.abs(stripXRef.current - targetX) < 1) {
        finalizeSlideSwitch(clamped);
        return;
      }

      clearStripTransition();
      const seq = stripSeqRef.current;
      const timer = setTimeout(() => {
        if (stripSeqRef.current !== seq) return;
        finalizeSlideSwitch(clamped);
      }, SLIDE_TRANSITION_FALLBACK_MS);

      stripTransitionRef.current = { targetIndex: clamped, seq, timer };
      setStripTransform(targetX, true);
    },
    [total, finalizeSlideSwitch, clearStripTransition, setStripTransform]
  );

  const reportIndexOnClose = useCallback(() => {
    const finalIndex =
      stripTransitionRef.current?.targetIndex ?? activeIndexRef.current;
    onIndexChangeRef.current?.(finalIndex);
  }, []);

  const requestClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    reportIndexOnClose();
    clearStripTransition();
    if (dialog && dialog.open) {
      isClosingFromPropRef.current = true;
      dialog.close();
      isClosingFromPropRef.current = false;
    }
    onCloseRef.current();
  }, [reportIndexOnClose, clearStripTransition]);

  // Open / close native top-layer <dialog> in sync with `open` prop.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && total > 0) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        clearStripTransition();
        pointersRef.current.clear();
        panStartRef.current = null;
        pinchStartRef.current = null;
        swipeStartRef.current = null;
        gestureMovedRef.current = false;
        didMultiTouchRef.current = false;
        viewRef.current = { scale: MIN_ZOOM, x: 0, y: 0 };
        activeIndexRef.current = clampedInitialIndex;
        setStripTransform(0, false);
      }
      if (!dialog.open) {
        dialog.showModal();
      }
      const frame = getActiveFrame();
      if (frame && viewRef.current.scale === MIN_ZOOM) {
        frame.style.transition = "none";
        frame.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
      }
    } else if (dialog.open) {
      wasOpenRef.current = false;
      clearStripTransition();
      isClosingFromPropRef.current = true;
      dialog.close();
      isClosingFromPropRef.current = false;
    } else {
      wasOpenRef.current = false;
      clearStripTransition();
    }
  }, [open, total, clampedInitialIndex, clearStripTransition, setStripTransform, getActiveFrame]);

  useEffect(() => {
    return () => {
      clearStripTransition();
    };
  }, [clearStripTransition]);

  // Zero-shift strip reset immediately after React promotes the incoming slide to center.
  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    if (resetStripOnCommitRef.current) {
      resetStripOnCommitRef.current = false;
      setStripTransform(0, false);
    }
    const frame = getActiveFrame();
    if (frame && viewRef.current.scale === MIN_ZOOM) {
      frame.style.transition = "none";
      frame.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
    }
  }, [open, activeIndex, setStripTransform, getActiveFrame]);

  // Transfer focus to the opposite arrow if the focused arrow becomes disabled.
  useEffect(() => {
    if (!open || total <= 1) return;
    const activeEl = document.activeElement;
    if (safeIndex === 0 && activeEl === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (safeIndex === total - 1 && activeEl === nextBtnRef.current) {
      prevBtnRef.current?.focus();
    }
  }, [open, safeIndex, total]);

  // Measure the full-viewport stage with ResizeObserver.
  useEffect(() => {
    if (!open) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const updateSize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      setStageSize((prev) =>
        Math.abs(prev.width - w) < 0.5 && Math.abs(prev.height - h) < 0.5
          ? prev
          : { width: w, height: h }
      );
    };

    const rect = stageEl.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    if (typeof ResizeObserver === "undefined") {
      const onResize = () => {
        const r = stageEl.getBoundingClientRect();
        updateSize(r.width, r.height);
      };
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(stageEl);
    return () => observer.disconnect();
  }, [open]);

  // Re-clamp zoom/pan ONLY when zoomed (>1x) so naturalSizes loading or aspect-ratio changes
  // at 1x zoom can never interrupt a slide drag or transition.
  useEffect(() => {
    if (!open || baseSize.width <= 0 || stageSize.width <= 0) return;
    if (viewRef.current.scale <= 1.001) return;
    commitView(viewRef.current, false);
  }, [open, baseSize.width, baseSize.height, stageSize.width, stageSize.height, commitView]);

  // Reset any in-flight strip offset cleanly on viewport width change (rotation/resize).
  const prevStageWidthRef = useRef(0);
  useEffect(() => {
    if (!open || stageSize.width <= 0) return;
    if (
      prevStageWidthRef.current > 0 &&
      Math.abs(prevStageWidthRef.current - stageSize.width) >= 1
    ) {
      if (stripTransitionRef.current) {
        finalizeSlideSwitch(stripTransitionRef.current.targetIndex);
      } else if (!swipeStartRef.current && stripXRef.current !== 0) {
        setStripTransform(0, false);
      }
    }
    prevStageWidthRef.current = stageSize.width;
  }, [open, stageSize.width, finalizeSlideSwitch, setStripTransform]);

  // Detect already-cached HD images for mounted slots immediately.
  useEffect(() => {
    if (!open) return;
    for (const [key, img] of hdImgRefs.current.entries()) {
      if (img.complete && img.naturalWidth > 0) {
        setInstantHdKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
        setLoadedHdKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
        setNaturalSizes((prev) => {
          const existing = prev[key];
          if (
            existing &&
            existing.width === img.naturalWidth &&
            existing.height === img.naturalHeight
          ) {
            return prev;
          }
          return {
            ...prev,
            [key]: { width: img.naturalWidth, height: img.naturalHeight },
          };
        });
      }
    }
  }, [open, safeIndex]);

  // Prevent browser zoom (wheel / Ctrl+wheel / trackpad pinch / Safari gestures / Ctrl+/-/0)
  // while the lightbox is open, and map zoom/pan/slide controls cleanly.
  useEffect(() => {
    if (!open) return;

    function onWheel(e: WheelEvent) {
      e.preventDefault();
      e.stopPropagation();

      const dy = normalizeWheelDeltaY(e, stageSizeRef.current.height);
      if (dy === 0) return;

      const sensitivity =
        e.ctrlKey || e.metaKey ? PINCH_WHEEL_SENSITIVITY : WHEEL_SENSITIVITY;
      const factor = Math.exp(
        clamp(-dy * sensitivity, -MAX_WHEEL_STEP_LOG, MAX_WHEEL_STEP_LOG)
      );
      zoomAtPoint(viewRef.current.scale * factor, e.clientX, e.clientY, false);
    }

    function onTouchMoveGuard(e: TouchEvent) {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    }

    const onGestureGuard: EventListener = (e) => {
      e.preventDefault();
    };

    function onKeyDown(e: KeyboardEvent) {
      const hasZoomMod = e.ctrlKey || e.metaKey;

      if (e.key === "+" || e.key === "=") {
        if (hasZoomMod || !e.altKey) {
          e.preventDefault();
          zoomBy(ZOOM_BUTTON_FACTOR, true);
        }
        return;
      }

      if (e.key === "-" || e.key === "_") {
        if (hasZoomMod || !e.altKey) {
          e.preventDefault();
          zoomBy(1 / ZOOM_BUTTON_FACTOR, true);
        }
        return;
      }

      if (e.key === "0") {
        if (hasZoomMod || !e.altKey) {
          e.preventDefault();
          resetZoom(true);
        }
        return;
      }

      if (hasZoomMod || e.altKey) return;

      const isZoomed = viewRef.current.scale > 1.001;
      const navBase =
        stripTransitionRef.current?.targetIndex ?? activeIndexRef.current;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (isZoomed) {
          commitView(
            {
              ...viewRef.current,
              x: viewRef.current.x + KEY_PAN_STEP_PX,
            },
            true
          );
        } else if (total > 1) {
          goToSlide(navBase - 1);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isZoomed) {
          commitView(
            {
              ...viewRef.current,
              x: viewRef.current.x - KEY_PAN_STEP_PX,
            },
            true
          );
        } else if (total > 1) {
          goToSlide(navBase + 1);
        }
      } else if (e.key === "ArrowUp" && isZoomed) {
        e.preventDefault();
        commitView(
          {
            ...viewRef.current,
            y: viewRef.current.y + KEY_PAN_STEP_PX,
          },
          true
        );
      } else if (e.key === "ArrowDown" && isZoomed) {
        e.preventDefault();
        commitView(
          {
            ...viewRef.current,
            y: viewRef.current.y - KEY_PAN_STEP_PX,
          },
          true
        );
      }
    }

    window.addEventListener("wheel", onWheel, {
      passive: false,
      capture: true,
    });
    window.addEventListener("touchmove", onTouchMoveGuard, {
      passive: false,
      capture: true,
    });
    document.addEventListener("gesturestart", onGestureGuard, {
      passive: false,
      capture: true,
    });
    document.addEventListener("gesturechange", onGestureGuard, {
      passive: false,
      capture: true,
    });
    document.addEventListener("gestureend", onGestureGuard, {
      passive: false,
      capture: true,
    });
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("wheel", onWheel, true);
      window.removeEventListener("touchmove", onTouchMoveGuard, true);
      document.removeEventListener("gesturestart", onGestureGuard, true);
      document.removeEventListener("gesturechange", onGestureGuard, true);
      document.removeEventListener("gestureend", onGestureGuard, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, total, zoomAtPoint, zoomBy, resetZoom, commitView, goToSlide]);

  function handleDialogClose(e: SyntheticEvent<HTMLDialogElement>) {
    const dialog = e.currentTarget;
    dialog.returnValue = "";
    if (isClosingFromPropRef.current || !wasOpenRef.current) return;
    wasOpenRef.current = false;
    reportIndexOnClose();
    clearStripTransition();
    onCloseRef.current();
  }

  function handleStripTransitionEnd(e: React.TransitionEvent<HTMLDivElement>) {
    if (e.target !== stripRef.current || e.propertyName !== "transform") return;
    const pending = stripTransitionRef.current;
    if (!pending) return;
    finalizeSlideSwitch(pending.targetIndex);
  }

  function isPointOutsideImage(clientX: number, clientY: number): boolean {
    const frame = getActiveFrame();
    if (!frame) return true;
    const rect = frame.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  function beginPinchFromActivePointers() {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return;
    const [a, b] = pts;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist < 1) return;
    if (stripTransitionRef.current) {
      finalizeSlideSwitch(stripTransitionRef.current.targetIndex);
    } else if (stripXRef.current !== 0) {
      setStripTransform(0, false);
    }
    pinchStartRef.current = {
      dist,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      view: { ...viewRef.current },
    };
    panStartRef.current = null;
    swipeStartRef.current = null;
    didMultiTouchRef.current = true;
    gestureMovedRef.current = true;
    setIsDragging(true);
  }

  function handleStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (
      e.target instanceof Element &&
      e.target.closest("button, a, [data-lightbox-control='true']")
    ) {
      return;
    }

    // If a slide animation is mid-flight, finish it cleanly before starting a new drag.
    if (stripTransitionRef.current) {
      finalizeSlideSwitch(stripTransitionRef.current.targetIndex);
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events that cannot be captured.
    }

    const pointers = pointersRef.current;
    if (pointers.size === 0) {
      gestureMovedRef.current = false;
      didMultiTouchRef.current = false;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2) {
      beginPinchFromActivePointers();
      return;
    }

    if (viewRef.current.scale > 1.001) {
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        originX: viewRef.current.x,
        originY: viewRef.current.y,
      };
      swipeStartRef.current = null;
      setIsDragging(true);
    } else {
      panStartRef.current = null;
      const now = performance.now();
      swipeStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        startedOutsideImage: isPointOutsideImage(e.clientX, e.clientY),
        horizontalLocked: false,
        lastX: e.clientX,
        lastTime: now,
        velocityX: 0,
      };
    }
  }

  function handleStagePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2) {
      const pinch = pinchStartRef.current;
      const stageEl = stageRef.current;
      if (!pinch || !stageEl) {
        beginPinchFromActivePointers();
        return;
      }

      const [a, b] = Array.from(pointers.values());
      const currDist = Math.hypot(b.x - a.x, b.y - a.y);
      if (currDist < 1) return;

      const currMidX = (a.x + b.x) / 2;
      const currMidY = (a.y + b.y) / 2;
      const rect = stageEl.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const rawScale = pinch.view.scale * (currDist / pinch.dist);
      const nextScale = clamp(rawScale, MIN_ZOOM, MAX_ZOOM);
      const normalizedScale = nextScale < 1.02 ? MIN_ZOOM : nextScale;
      const ratio = normalizedScale / pinch.view.scale;

      const startOx = pinch.midX - centerX;
      const startOy = pinch.midY - centerY;
      const currOx = currMidX - centerX;
      const currOy = currMidY - centerY;

      commitView(
        {
          scale: normalizedScale,
          x: currOx - (startOx - pinch.view.x) * ratio,
          y: currOy - (startOy - pinch.view.y) * ratio,
        },
        false
      );
      return;
    }

    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      if (Math.hypot(dx, dy) >= TAP_SLOP_PX) {
        gestureMovedRef.current = true;
      }
      commitView(
        {
          scale: viewRef.current.scale,
          x: panStartRef.current.originX + dx,
          y: panStartRef.current.originY + dy,
        },
        false
      );
      return;
    }

    const swipe = swipeStartRef.current;
    if (swipe) {
      const now = performance.now();
      const dt = now - swipe.lastTime;
      if (dt > 0) {
        const instV = (e.clientX - swipe.lastX) / dt;
        swipe.velocityX = swipe.velocityX * 0.35 + instV * 0.65;
        swipe.lastX = e.clientX;
        swipe.lastTime = now;
      }

      const dx = e.clientX - swipe.clientX;
      const dy = e.clientY - swipe.clientY;
      if (Math.hypot(dx, dy) >= TAP_SLOP_PX) {
        gestureMovedRef.current = true;
      }
      if (total > 1 && viewRef.current.scale <= 1.001) {
        if (
          !swipe.horizontalLocked &&
          Math.abs(dx) >= SLIDE_SWIPE_LOCK_PX &&
          Math.abs(dx) > Math.abs(dy) * 1.15
        ) {
          swipe.horizontalLocked = true;
        }
        if (swipe.horizontalLocked) {
          const atStartEdge = activeIndexRef.current === 0 && dx > 0;
          const atEndEdge = activeIndexRef.current === total - 1 && dx < 0;
          const visualDx = atStartEdge || atEndEdge ? dx * 0.25 : dx;
          setStripTransform(visualDx, false);
        }
      }
    }
  }

  function handleStagePointerEnd(
    e: ReactPointerEvent<HTMLDivElement>,
    cancelled: boolean
  ) {
    const pointers = pointersRef.current;
    const hadPointer = pointers.delete(e.pointerId);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released.
    }

    if (!hadPointer) return;

    // Transition smoothly back to 1-finger pan when lifting one finger of a pinch.
    if (pointers.size === 1) {
      pinchStartRef.current = null;
      const remaining = Array.from(pointers.values())[0];
      if (viewRef.current.scale > 1.001) {
        panStartRef.current = {
          clientX: remaining.x,
          clientY: remaining.y,
          originX: viewRef.current.x,
          originY: viewRef.current.y,
        };
      } else {
        panStartRef.current = null;
      }
      return;
    }

    if (pointers.size === 0) {
      const swipeStart = swipeStartRef.current;
      const moved = gestureMovedRef.current;
      const wasMulti = didMultiTouchRef.current;
      panStartRef.current = null;
      pinchStartRef.current = null;
      swipeStartRef.current = null;
      setIsDragging(false);

      if (cancelled || wasMulti) {
        if (stripXRef.current !== 0) {
          setStripTransform(0, true);
        }
        return;
      }

      // Single-pointer interactions at 1x zoom: swipe slides or backdrop tap to close.
      if (swipeStart && viewRef.current.scale <= 1.001) {
        const dx = e.clientX - swipeStart.clientX;
        const dy = e.clientY - swipeStart.clientY;
        const distThreshold =
          stageSizeRef.current.width > 0
            ? Math.min(
                SLIDE_SWIPE_THRESHOLD_PX,
                stageSizeRef.current.width * SLIDE_SWIPE_THRESHOLD_RATIO
              )
            : SLIDE_SWIPE_THRESHOLD_PX;
        const matchesFlick =
          Math.abs(dx) >= SLIDE_FLICK_MIN_PX &&
          Math.abs(swipeStart.velocityX) >= SLIDE_FLICK_VELOCITY &&
          Math.sign(swipeStart.velocityX) === Math.sign(dx);

        if (
          total > 1 &&
          Math.abs(dx) > Math.abs(dy) * 1.15 &&
          (Math.abs(dx) >= distThreshold || matchesFlick)
        ) {
          const step: 1 | -1 = dx < 0 ? 1 : -1;
          const nextIdx = activeIndexRef.current + step;
          if (nextIdx >= 0 && nextIdx < total) {
            goToSlide(nextIdx, { animate: true });
            return;
          }
        }

        if (swipeStart.horizontalLocked || stripXRef.current !== 0) {
          setStripTransform(0, true);
          return;
        }

        if (
          !moved &&
          swipeStart.startedOutsideImage &&
          isPointOutsideImage(e.clientX, e.clientY)
        ) {
          requestClose();
        }
      }
    }
  }

  function handleStageDoubleClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (
      e.target instanceof Element &&
      e.target.closest("button, a, [data-lightbox-control='true']")
    ) {
      return;
    }
    if (isPointOutsideImage(e.clientX, e.clientY)) return;

    if (viewRef.current.scale > 1.001) {
      resetZoom(true);
    } else {
      zoomAtPoint(DOUBLE_CLICK_ZOOM, e.clientX, e.clientY, true);
    }
  }

  function handleImageLoad(
    key: string,
    isHd: boolean,
    img: HTMLImageElement
  ) {
    if (isHd) {
      setLoadedHdKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    }
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSizes((prev) => {
        const existing = prev[key];
        if (
          existing &&
          existing.width === img.naturalWidth &&
          existing.height === img.naturalHeight
        ) {
          return prev;
        }
        return {
          ...prev,
          [key]: { width: img.naturalWidth, height: img.naturalHeight },
        };
      });
    }
  }

  const isZoomed = zoomPercent > 100;
  const canZoomIn = zoomPercent < Math.round(MAX_ZOOM * 100);

  // Mount active slide + immediate neighbors (±1) so dragging reveals the real
  // adjacent photo with zero black gap and reuses decoded DOM <img> nodes across switches.
  const mountedIndices: number[] = [];
  if (open && total > 0) {
    if (safeIndex - 1 >= 0) mountedIndices.push(safeIndex - 1);
    mountedIndices.push(safeIndex);
    if (safeIndex + 1 < total) mountedIndices.push(safeIndex + 1);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={
        title ? `${title} full-screen preview` : "Full-screen design preview"
      }
      data-lightbox="true"
      onClose={handleDialogClose}
      className="image-lightbox"
    >
      {open && activeSlide && (
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={(e) => handleStagePointerEnd(e, false)}
          onPointerCancel={(e) => handleStagePointerEnd(e, true)}
          onLostPointerCapture={(e) => handleStagePointerEnd(e, true)}
          onDoubleClick={handleStageDoubleClick}
          className={`relative flex h-full w-full items-center justify-center overflow-hidden touch-none select-none ${
            isZoomed
              ? isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-zoom-in"
          }`}
        >
          {/* Compositor-only 3-pane slide strip */}
          <div
            ref={stripRef}
            onTransitionEnd={handleStripTransitionEnd}
            style={{ willChange: total > 1 ? "transform" : undefined }}
            className="absolute inset-0"
          >
            {mountedIndices.map((idx) => {
              const slide = resolvedSlides[idx];
              const slideKey = getSlideKey(slide);
              const isActive = idx === safeIndex;
              const offsetIndex = idx - safeIndex;
              const nat = naturalSizes[slideKey] ?? {
                width: Math.max(1, slide.width || width),
                height: Math.max(1, slide.height || height),
              };
              const fit =
                stageSize.width > 0 && stageSize.height > 0
                  ? computeFitSize(stageSize, nat.width, nat.height)
                  : null;
              const frameStyle = fit
                ? { width: `${fit.width}px`, height: `${fit.height}px` }
                : {
                    maxWidth: "calc(100% - 2rem)",
                    maxHeight: "calc(100% - 2rem)",
                  };
              const showHd =
                slide.hdUrl !== slide.thumbUrl && !failedHdKeys[slideKey];
              const isHdLoaded = Boolean(loadedHdKeys[slideKey]);
              const isHdInstant = Boolean(instantHdKeys[slideKey]);
              const slotX = offsetIndex * stepPx;

              return (
                <div
                  key={slide.id}
                  aria-hidden={!isActive}
                  style={{
                    transform: `translate3d(${slotX}px, 0px, 0px)`,
                    visibility: !isActive && isZoomed ? "hidden" : "visible",
                  }}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div
                    ref={(node) => {
                      if (node) {
                        frameRefs.current.set(slideKey, node);
                      } else {
                        frameRefs.current.delete(slideKey);
                      }
                    }}
                    style={{
                      ...frameStyle,
                      transformOrigin: "center center",
                      willChange: isActive ? "transform" : undefined,
                    }}
                    className="relative flex shrink-0 items-center justify-center"
                  >
                    <img
                      src={slide.thumbUrl}
                      alt={
                        total > 1
                          ? `${alt} — photo ${idx + 1} of ${total}`
                          : alt
                      }
                      width={slide.width}
                      height={slide.height}
                      decoding="async"
                      draggable={false}
                      onLoad={(e) =>
                        handleImageLoad(slideKey, false, e.currentTarget)
                      }
                      className="pointer-events-none h-full w-full object-contain select-none"
                    />
                    {showHd && (
                      <img
                        ref={(node) => {
                          if (node) {
                            hdImgRefs.current.set(slideKey, node);
                          } else {
                            hdImgRefs.current.delete(slideKey);
                          }
                        }}
                        src={slide.hdUrl}
                        alt=""
                        aria-hidden="true"
                        width={slide.width}
                        height={slide.height}
                        decoding="async"
                        draggable={false}
                        onLoad={(e) =>
                          handleImageLoad(slideKey, true, e.currentTarget)
                        }
                        onError={() =>
                          setFailedHdKeys((prev) =>
                            prev[slideKey]
                              ? prev
                              : { ...prev, [slideKey]: true }
                          )
                        }
                        className={`pointer-events-none absolute inset-0 h-full w-full object-contain select-none ${
                          isHdInstant
                            ? ""
                            : "transition-opacity duration-200 motion-reduce:transition-none"
                        } ${isHdLoaded ? "opacity-100" : "opacity-0"}`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Top Bar: Counter / Title + Close */}
          <div
            data-lightbox-control="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 p-[max(0.75rem,env(safe-area-inset-top))] sm:p-5"
          >
            <div className="flex min-w-0 items-center gap-2">
              {total > 1 && (
                <span
                  aria-live="polite"
                  className="shrink-0 rounded-full border border-white/15 bg-black/80 px-3 py-1 text-xs font-medium tabular-nums text-white"
                >
                  {safeIndex + 1} / {total}
                </span>
              )}
              {title && (
                <span className="hidden truncate rounded-full border border-white/15 bg-black/80 px-3.5 py-1 text-xs font-medium text-white/90 sm:inline-block">
                  {title}
                </span>
              )}
            </div>

            <button
              type="button"
              autoFocus
              onClick={(e) => {
                e.stopPropagation();
                requestClose();
              }}
              aria-label="Close full-screen viewer"
              title="Close (Esc)"
              className="pointer-events-auto inline-flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-black/80 text-white shadow-lg transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* Multi-slide Previous / Next Controls */}
          {total > 1 && (
            <>
              <button
                ref={prevBtnRef}
                type="button"
                data-lightbox-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  const base =
                    stripTransitionRef.current?.targetIndex ??
                    activeIndexRef.current;
                  goToSlide(base - 1);
                }}
                disabled={safeIndex === 0}
                aria-label="Previous photo"
                className="pointer-events-auto absolute top-1/2 left-3 z-20 inline-flex size-10 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-black/80 text-white shadow-lg transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-0 sm:left-5"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                ref={nextBtnRef}
                type="button"
                data-lightbox-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  const base =
                    stripTransitionRef.current?.targetIndex ??
                    activeIndexRef.current;
                  goToSlide(base + 1);
                }}
                disabled={safeIndex === total - 1}
                aria-label="Next photo"
                className="pointer-events-auto absolute top-1/2 right-3 z-20 inline-flex size-10 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-black/80 text-white shadow-lg transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-0 sm:right-5"
              >
                <ChevronRight className="size-5" />
              </button>
            </>
          )}

          {/* Bottom Floating Zoom Controls Toolbar */}
          <div
            data-lightbox-control="true"
            role="toolbar"
            aria-label="Image zoom controls"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute bottom-[max(0.875rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/20 bg-black/80 p-1 text-white shadow-2xl sm:bottom-5"
          >
            <button
              type="button"
              onClick={() => zoomBy(1 / ZOOM_BUTTON_FACTOR, true)}
              disabled={!isZoomed}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="inline-flex size-9 touch-manipulation items-center justify-center rounded-full text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Minus className="size-4" />
            </button>

            <span
              aria-live="polite"
              className="w-12 text-center text-xs font-medium tabular-nums text-white/90"
            >
              {zoomPercent}%
            </span>

            <button
              type="button"
              onClick={() => zoomBy(ZOOM_BUTTON_FACTOR, true)}
              disabled={!canZoomIn}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="inline-flex size-9 touch-manipulation items-center justify-center rounded-full text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Plus className="size-4" />
            </button>

            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/20" />

            <button
              type="button"
              onClick={() => resetZoom(true)}
              disabled={!isZoomed}
              aria-label="Reset zoom"
              title="Reset zoom (0)"
              className="inline-flex h-9 touch-manipulation items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <RotateCcw className="size-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
