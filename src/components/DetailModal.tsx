"use client";

import { useCallback, useEffect, useRef } from "react";
import { DesignDetailContent } from "@/components/DesignDetailContent";
import type { FeedImageItem } from "@/lib/feed";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

const MAX_RUBBER_BAND_PX = 40;
const RUBBER_BAND_SPRING = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
const WHEEL_IDLE_MS = 140;
const MAX_WHEEL_ACCUM_PX = 450;
const TOUCH_DRAG_SLOP_PX = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeWheelDeltaY(e: WheelEvent, container: HTMLElement): number {
  if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return e.deltaY * 16;
  }
  if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return e.deltaY * container.clientHeight;
  }
  return e.deltaY;
}

function canElementScrollInDirection(el: HTMLElement, deltaY: number): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  if (deltaY > 0) {
    return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  }
  if (deltaY < 0) {
    return el.scrollTop > 0.5;
  }
  return false;
}

function hasScrollableDescendant(
  target: EventTarget | null,
  boundaryEl: HTMLElement,
  deltaY: number
): boolean {
  if (deltaY === 0) return false;
  let current: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  while (current && current !== boundaryEl) {
    const overflowY = window.getComputedStyle(current).overflowY;
    if (
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay") &&
      canElementScrollInDirection(current, deltaY)
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

function hasHorizontalScrollableDescendant(
  target: EventTarget | null,
  boundaryEl: HTMLElement
): boolean {
  let current: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  while (current && current !== boundaryEl) {
    const overflowX = window.getComputedStyle(current).overflowX;
    if (
      (overflowX === "auto" ||
        overflowX === "scroll" ||
        overflowX === "overlay") &&
      current.scrollWidth > current.clientWidth + 1
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

function dampRubberBandOffset(rawDelta: number): number {
  if (rawDelta === 0) return 0;
  const sign = rawDelta > 0 ? 1 : -1;
  const abs = Math.abs(rawDelta);
  const damped = MAX_RUBBER_BAND_PX * (1 - Math.exp(-abs / 95));
  return sign * Math.min(MAX_RUBBER_BAND_PX, Math.round(damped * 10) / 10);
}

function findTouchById(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

function isTopmostDialog(dialogEl: HTMLElement | null): boolean {
  if (!dialogEl) return false;
  const openDialogs = document.querySelectorAll('[aria-modal="true"]');
  if (openDialogs.length === 0) return true;
  return openDialogs[openDialogs.length - 1] === dialogEl;
}

interface DetailModalProps {
  design: FeedImageItem | null;
  onClose: () => void;
  onSelectDesign: (design: FeedImageItem) => void;
}

export function DetailModal({
  design,
  onClose,
  onSelectDesign,
}: DetailModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const resetRubberBandRef = useRef<(() => void) | null>(null);
  const suppressBackdropClickRef = useRef(false);
  const mouseDownInsideCardRef = useRef(false);
  const hasPushedHistoryRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isOpen = design !== null;
  const designId = design?.id ?? null;

  const handleManualClose = useCallback(() => {
    if (hasPushedHistoryRef.current) {
      hasPushedHistoryRef.current = false;
      onCloseRef.current();
      window.history.back();
      return;
    }
    onCloseRef.current();
  }, []);

  const handleBackdropClick = useCallback(() => {
    if (suppressBackdropClickRef.current) {
      suppressBackdropClickRef.current = false;
      return;
    }
    if (mouseDownInsideCardRef.current) {
      mouseDownInsideCardRef.current = false;
      return;
    }
    handleManualClose();
  }, [handleManualClose]);

  const handleNavigateAway = useCallback(() => {
    hasPushedHistoryRef.current = false;
    onCloseRef.current();
  }, []);

  // Push one lightweight history state when opening so Browser Back closes the modal.
  useEffect(() => {
    if (!isOpen) return;

    window.history.pushState(
      { ...(window.history.state ?? {}), cddDetailModal: true },
      ""
    );
    hasPushedHistoryRef.current = true;

    function onPopState() {
      if (hasPushedHistoryRef.current) {
        hasPushedHistoryRef.current = false;
        onCloseRef.current();
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [isOpen]);

  // Lock background scroll across desktop & mobile and handle Escape cleanly.
  useEffect(() => {
    if (!isOpen) return;

    const lockToken = Symbol("DetailModal");
    const releaseScrollLock = acquireBackgroundScrollLock(lockToken);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isTopmostDialog(backdropRef.current)) {
        handleManualClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      releaseScrollLock();
    };
  }, [isOpen, handleManualClose]);

  // Prevent backdrop scroll chaining and drive rubber-band overscroll on touch + wheel.
  useEffect(() => {
    if (!isOpen) return;

    const backdropEl = backdropRef.current;
    const containerEl = scrollContainerRef.current;
    if (!backdropEl || !containerEl) return;

    const backdrop = backdropEl;
    const container = containerEl;

    let currentOffsetPx = 0;
    let wheelAccumPx = 0;
    let wheelIdleTimer: ReturnType<typeof setTimeout> | null = null;
    let springCleanupTimer: ReturnType<typeof setTimeout> | null = null;

    let touchMode: "none" | "backdrop" | "card" = "none";
    let activeTouchId: number | null = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchY = 0;
    let touchRubberEdge: "top" | "bottom" | null = null;
    let touchRubberOriginY = 0;
    let wasAtTopOnStart = false;
    let wasAtBottomOnStart = false;
    let scrolledDuringTouch = false;

    function clearWheelIdleTimer() {
      if (wheelIdleTimer !== null) {
        clearTimeout(wheelIdleTimer);
        wheelIdleTimer = null;
      }
    }

    function clearSpringCleanupTimer() {
      if (springCleanupTimer !== null) {
        clearTimeout(springCleanupTimer);
        springCleanupTimer = null;
      }
    }

    function applyActiveTransform(offsetPx: number) {
      clearSpringCleanupTimer();
      currentOffsetPx = offsetPx;
      container.style.transition = "none";
      container.style.transform =
        offsetPx === 0 ? "" : `translateY(${offsetPx}px)`;
    }

    function resetImmediate() {
      clearWheelIdleTimer();
      clearSpringCleanupTimer();
      wheelAccumPx = 0;
      touchRubberEdge = null;
      currentOffsetPx = 0;
      container.style.transition = "";
      container.style.transform = "";
    }

    function springBackToRest() {
      clearWheelIdleTimer();
      wheelAccumPx = 0;
      touchRubberEdge = null;

      if (currentOffsetPx === 0) {
        container.style.transition = "";
        container.style.transform = "";
        return;
      }

      // Commit the stretched transform before transitioning smoothly back to 0px.
      currentOffsetPx = 0;
      void container.offsetWidth;
      container.style.transition = RUBBER_BAND_SPRING;
      container.style.transform = "translateY(0px)";

      clearSpringCleanupTimer();
      springCleanupTimer = setTimeout(() => {
        springCleanupTimer = null;
        if (currentOffsetPx === 0) {
          container.style.transition = "";
          container.style.transform = "";
        }
      }, 360);
    }

    function scheduleWheelSpringBack() {
      clearWheelIdleTimer();
      wheelIdleTimer = setTimeout(() => {
        wheelIdleTimer = null;
        springBackToRest();
      }, WHEEL_IDLE_MS);
    }

    resetRubberBandRef.current = resetImmediate;

    function onTransitionEnd(e: TransitionEvent) {
      if (e.target !== container || e.propertyName !== "transform") return;
      if (currentOffsetPx === 0) {
        clearSpringCleanupTimer();
        container.style.transition = "";
        container.style.transform = "";
      }
    }

    function onWheel(e: WheelEvent) {
      const target = e.target;
      if (!container.contains(target as Node)) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (touchMode === "card") return;

      const deltaY = normalizeWheelDeltaY(e, container);
      if (deltaY === 0) return;

      if (
        wheelAccumPx === 0 &&
        Math.abs(e.deltaX) > Math.abs(deltaY)
      ) {
        return;
      }

      if (
        wheelAccumPx === 0 &&
        Math.abs(e.deltaX) > 4 &&
        hasHorizontalScrollableDescendant(target, container)
      ) {
        return;
      }

      if (
        wheelAccumPx === 0 &&
        hasScrollableDescendant(target, container, deltaY)
      ) {
        return;
      }

      const atTop = container.scrollTop <= 0.5;
      const atBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 1;

      if (wheelAccumPx !== 0) {
        const nextAccum = clamp(
          wheelAccumPx - deltaY,
          -MAX_WHEEL_ACCUM_PX,
          MAX_WHEEL_ACCUM_PX
        );

        if (
          (wheelAccumPx > 0 && nextAccum <= 0) ||
          (wheelAccumPx < 0 && nextAccum >= 0)
        ) {
          wheelAccumPx = 0;
          clearWheelIdleTimer();
          applyActiveTransform(0);
          return;
        }

        if ((nextAccum > 0 && atTop) || (nextAccum < 0 && atBottom)) {
          if (e.cancelable) e.preventDefault();
          wheelAccumPx = nextAccum;
          applyActiveTransform(dampRubberBandOffset(wheelAccumPx));
          scheduleWheelSpringBack();
          return;
        }

        wheelAccumPx = 0;
        clearWheelIdleTimer();
        applyActiveTransform(0);
        return;
      }

      const overscrollingTop = atTop && deltaY < 0;
      const overscrollingBottom = atBottom && deltaY > 0;
      if (!overscrollingTop && !overscrollingBottom) return;

      if (e.cancelable) e.preventDefault();
      wheelAccumPx = clamp(-deltaY, -MAX_WHEEL_ACCUM_PX, MAX_WHEEL_ACCUM_PX);
      applyActiveTransform(dampRubberBandOffset(wheelAccumPx));
      scheduleWheelSpringBack();
    }

    function onTouchStart(e: TouchEvent) {
      if (e.touches.length !== 1) {
        touchMode = "none";
        activeTouchId = null;
        if (currentOffsetPx !== 0) {
          springBackToRest();
        }
        return;
      }

      const touch = e.touches[0];
      if (!container.contains(e.target as Node)) {
        touchMode = "backdrop";
        activeTouchId = touch.identifier;
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        suppressBackdropClickRef.current = false;
        return;
      }

      suppressBackdropClickRef.current = false;
      clearWheelIdleTimer();
      wheelAccumPx = 0;

      touchMode = "card";
      activeTouchId = touch.identifier;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      lastTouchY = touch.clientY;
      touchRubberEdge = null;
      touchRubberOriginY = touch.clientY;
      scrolledDuringTouch = false;
      wasAtTopOnStart = container.scrollTop <= 0.5;
      wasAtBottomOnStart =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 1;
    }

    function onTouchMove(e: TouchEvent) {
      if (touchMode === "backdrop") {
        const touch =
          activeTouchId !== null
            ? (findTouchById(e.touches, activeTouchId) ?? e.touches[0])
            : e.touches[0];
        if (touch) {
          const dist = Math.hypot(
            touch.clientX - touchStartX,
            touch.clientY - touchStartY
          );
          if (dist >= TOUCH_DRAG_SLOP_PX) {
            suppressBackdropClickRef.current = true;
          }
        }
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (touchMode !== "card" || activeTouchId === null) return;
      if (e.touches.length !== 1) {
        touchMode = "none";
        activeTouchId = null;
        if (currentOffsetPx !== 0) {
          springBackToRest();
        }
        return;
      }

      const touch = findTouchById(e.touches, activeTouchId) ?? e.touches[0];
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      const stepDy = touch.clientY - lastTouchY;
      lastTouchY = touch.clientY;

      if (
        touchRubberEdge === null &&
        Math.abs(dx) > Math.abs(dy) &&
        (Math.abs(dx) >= TOUCH_DRAG_SLOP_PX ||
          hasHorizontalScrollableDescendant(e.target, container))
      ) {
        touchMode = "none";
        return;
      }

      if (touchRubberEdge !== null) {
        const pull = touch.clientY - touchRubberOriginY;
        const stillPulling = touchRubberEdge === "top" ? pull > 0 : pull < 0;
        if (stillPulling) {
          if (e.cancelable) e.preventDefault();
          applyActiveTransform(dampRubberBandOffset(pull));
        } else {
          touchRubberEdge = null;
          scrolledDuringTouch = true;
          applyActiveTransform(0);
        }
        return;
      }

      if (stepDy === 0) return;

      const scrollDelta = -stepDy;
      if (hasScrollableDescendant(e.target, container, scrollDelta)) {
        scrolledDuringTouch = true;
        return;
      }

      const atTop = container.scrollTop <= 0.5;
      const atBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 1;

      const edge: "top" | "bottom" | null =
        stepDy > 0 && atTop
          ? "top"
          : stepDy < 0 && atBottom
            ? "bottom"
            : null;

      if (edge === null) {
        scrolledDuringTouch = true;
        return;
      }

      if (!scrolledDuringTouch && Math.abs(dy) < TOUCH_DRAG_SLOP_PX) {
        return;
      }

      const wasAtEdgeOnStart =
        edge === "top" ? wasAtTopOnStart : wasAtBottomOnStart;
      touchRubberEdge = edge;
      touchRubberOriginY =
        !scrolledDuringTouch && wasAtEdgeOnStart
          ? touchStartY
          : touch.clientY - stepDy;
      if (e.cancelable) e.preventDefault();
      applyActiveTransform(
        dampRubberBandOffset(touch.clientY - touchRubberOriginY)
      );
    }

    function onTouchEndOrCancel() {
      if (
        touchMode === "card" &&
        (touchRubberEdge !== null || currentOffsetPx !== 0)
      ) {
        springBackToRest();
      }
      touchMode = "none";
      activeTouchId = null;
      touchRubberEdge = null;
    }

    backdrop.addEventListener("wheel", onWheel, { passive: false });
    backdrop.addEventListener("touchstart", onTouchStart, { passive: true });
    backdrop.addEventListener("touchmove", onTouchMove, { passive: false });
    backdrop.addEventListener("touchend", onTouchEndOrCancel, { passive: true });
    backdrop.addEventListener("touchcancel", onTouchEndOrCancel, {
      passive: true,
    });
    container.addEventListener("transitionend", onTransitionEnd);

    return () => {
      resetRubberBandRef.current = null;
      resetImmediate();
      backdrop.removeEventListener("wheel", onWheel);
      backdrop.removeEventListener("touchstart", onTouchStart);
      backdrop.removeEventListener("touchmove", onTouchMove);
      backdrop.removeEventListener("touchend", onTouchEndOrCancel);
      backdrop.removeEventListener("touchcancel", onTouchEndOrCancel);
      container.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [isOpen]);

  // Reset modal scroll & overscroll offset when switching designs inside the modal.
  useEffect(() => {
    if (!designId) return;
    resetRubberBandRef.current?.();
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [designId]);

  if (!design) return null;

  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-none bg-black/55 p-2.5 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onMouseDown={() => {
        mouseDownInsideCardRef.current = false;
      }}
      onClick={handleBackdropClick}
    >
      <div
        ref={scrollContainerRef}
        onMouseDown={(e) => {
          e.stopPropagation();
          mouseDownInsideCardRef.current = true;
        }}
        onClick={(e) => {
          mouseDownInsideCardRef.current = false;
          e.stopPropagation();
        }}
        className="relative max-h-[92dvh] w-full max-w-6xl overflow-y-auto overscroll-y-contain rounded-2xl border border-border bg-card shadow-soft"
      >
        <DesignDetailContent
          key={design.id}
          design={design}
          mode="modal"
          onSelectDesign={onSelectDesign}
          onNavigateAway={handleNavigateAway}
          onClose={handleManualClose}
        />
      </div>
    </div>
  );
}
