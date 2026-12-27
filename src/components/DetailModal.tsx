"use client";

import { useCallback, useEffect, useRef } from "react";
import { DesignDetailContent } from "@/components/DesignDetailContent";
import type { FeedImageItem } from "@/lib/feed";
import { acquireBackgroundScrollLock } from "@/lib/scroll-lock";

const MAX_RUBBER_BAND_PX = 40;
const RUBBER_BAND_SPRING = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
const BACKDROP_FADE_SPRING = "background-color 280ms ease-out";
const DISMISS_EXIT_MS = 230;
const DISMISS_EXIT_SPRING = `transform ${DISMISS_EXIT_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
const DISMISS_BACKDROP_EXIT = `background-color ${DISMISS_EXIT_MS}ms ease-out`;
const WHEEL_IDLE_MS = 90;
const MAX_WHEEL_HOLD_MS = 220;
const WHEEL_COOLDOWN_QUIET_MS = 180;
const WHEEL_MOMENTUM_MIN_DELTA_PX = 12;
const WHEEL_MOMENTUM_DECAY_RATIO = 0.4;
const MAX_WHEEL_ACCUM_PX = 240;
const TOUCH_DRAG_SLOP_PX = 5;
const DISMISS_ACTIVATE_SLOP_PX = 8;
const DISMISS_DISTANCE_PX = 110;
const DISMISS_VELOCITY_MIN_DISTANCE_PX = 56;
const DISMISS_VELOCITY_PX_PER_MS = 0.65;
const VELOCITY_STALE_MS = 100;
const BASE_BACKDROP_ALPHA = 0.55;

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

function isInsideDismissZone(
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
    if (current.dataset.modalDismissZone === "true") {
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

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
  const suppressInnerClickRef = useRef(false);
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

  const handleManualCloseRef = useRef(handleManualClose);
  handleManualCloseRef.current = handleManualClose;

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

  // Prevent backdrop scroll chaining, drive smooth stretchy rubber-band overscroll
  // (never stuck on trackpad momentum), and support music-player-style swipe-down
  // dismiss from the main modal image / top bar on mobile.
  useEffect(() => {
    if (!isOpen) return;

    const backdropEl = backdropRef.current;
    const containerEl = scrollContainerRef.current;
    if (!backdropEl || !containerEl) return;

    const backdrop = backdropEl;
    const container = containerEl;

    let currentOffsetPx = 0;
    let wheelAccumPx = 0;
    let wheelPeakAbsDeltaY = 0;
    let wheelStartedAtMs = 0;
    let wheelCooldownUntilMs = 0;
    let wheelCooldownEdge: "top" | "bottom" | null = null;
    let wheelIdleTimer: ReturnType<typeof setTimeout> | null = null;
    let springCleanupTimer: ReturnType<typeof setTimeout> | null = null;
    let dismissTimer: ReturnType<typeof setTimeout> | null = null;
    let clickSuppressTimer: ReturnType<typeof setTimeout> | null = null;
    let isDismissing = false;

    let touchMode: "none" | "backdrop" | "card" = "none";
    let activeTouchId: number | null = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchY = 0;
    let lastSampleY = 0;
    let lastSampleTimeMs = 0;
    let velocityY = 0;
    let touchRubberEdge: "top" | "bottom" | null = null;
    let touchRubberOriginY = 0;
    let canStartDismiss = false;
    let isDismissDragging = false;
    let dismissOriginY = 0;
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

    function clearDismissTimer() {
      if (dismissTimer !== null) {
        clearTimeout(dismissTimer);
        dismissTimer = null;
      }
    }

    function clearClickSuppressTimer() {
      if (clickSuppressTimer !== null) {
        clearTimeout(clickSuppressTimer);
        clickSuppressTimer = null;
      }
    }

    function scheduleClearInnerClickSuppress() {
      clearClickSuppressTimer();
      clickSuppressTimer = setTimeout(() => {
        clickSuppressTimer = null;
        suppressInnerClickRef.current = false;
      }, 150);
    }

    function applyRubberBandTransform(offsetPx: number) {
      clearSpringCleanupTimer();
      if (offsetPx !== 0 && prefersReducedMotion()) {
        currentOffsetPx = 0;
        container.style.transition = "";
        container.style.transform = "";
        return;
      }
      currentOffsetPx = offsetPx;
      container.style.transition = "none";
      container.style.transform =
        offsetPx === 0 ? "" : `translate3d(0, ${offsetPx}px, 0)`;
    }

    function applyDismissTransform(pullDownPx: number) {
      clearSpringCleanupTimer();
      const clamped = Math.max(0, pullDownPx);
      currentOffsetPx = clamped;
      const scale = Math.max(0.92, 1 - clamped / 2200);
      const alpha = Math.max(0.05, BASE_BACKDROP_ALPHA * (1 - clamped / 420));

      container.style.transition = "none";
      container.style.transform = `translate3d(0, ${clamped}px, 0) scale(${scale})`;
      backdrop.style.transition = "none";
      backdrop.style.backgroundColor = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
    }

    function resetImmediate() {
      clearWheelIdleTimer();
      clearSpringCleanupTimer();
      clearDismissTimer();
      clearClickSuppressTimer();
      wheelAccumPx = 0;
      wheelPeakAbsDeltaY = 0;
      wheelStartedAtMs = 0;
      wheelCooldownUntilMs = 0;
      wheelCooldownEdge = null;
      touchRubberEdge = null;
      isDismissDragging = false;
      isDismissing = false;
      currentOffsetPx = 0;
      suppressInnerClickRef.current = false;
      container.style.transition = "";
      container.style.transform = "";
      backdrop.style.transition = "";
      backdrop.style.backgroundColor = "";
    }

    function springBackToRest(withBackdropFade = false) {
      clearWheelIdleTimer();
      wheelAccumPx = 0;
      wheelPeakAbsDeltaY = 0;
      wheelStartedAtMs = 0;
      touchRubberEdge = null;
      isDismissDragging = false;

      if (
        (currentOffsetPx === 0 && !withBackdropFade) ||
        prefersReducedMotion()
      ) {
        currentOffsetPx = 0;
        container.style.transition = "";
        container.style.transform = "";
        backdrop.style.transition = "";
        backdrop.style.backgroundColor = "";
        return;
      }

      // Commit the stretched transform before transitioning smoothly back to 0px.
      currentOffsetPx = 0;
      void container.offsetWidth;
      container.style.transition = RUBBER_BAND_SPRING;
      container.style.transform = "translate3d(0, 0, 0)";
      if (withBackdropFade) {
        backdrop.style.transition = BACKDROP_FADE_SPRING;
        backdrop.style.backgroundColor = `rgba(0, 0, 0, ${BASE_BACKDROP_ALPHA})`;
      }

      clearSpringCleanupTimer();
      springCleanupTimer = setTimeout(() => {
        springCleanupTimer = null;
        if (currentOffsetPx === 0 && !isDismissing) {
          container.style.transition = "";
          container.style.transform = "";
          backdrop.style.transition = "";
          backdrop.style.backgroundColor = "";
        }
      }, 320);
    }

    function dismissWithAnimation() {
      if (isDismissing) return;
      isDismissing = true;
      clearWheelIdleTimer();
      clearSpringCleanupTimer();
      touchRubberEdge = null;
      isDismissDragging = false;

      if (prefersReducedMotion()) {
        handleManualCloseRef.current();
        return;
      }

      const exitY = Math.max(window.innerHeight, 640);
      void container.offsetWidth;
      container.style.transition = DISMISS_EXIT_SPRING;
      container.style.transform = `translate3d(0, ${exitY}px, 0) scale(0.95)`;
      backdrop.style.transition = DISMISS_BACKDROP_EXIT;
      backdrop.style.backgroundColor = "rgba(0, 0, 0, 0)";

      clearDismissTimer();
      dismissTimer = setTimeout(() => {
        dismissTimer = null;
        handleManualCloseRef.current();
      }, DISMISS_EXIT_MS);
    }

    function scheduleWheelSpringBack(delayMs = WHEEL_IDLE_MS) {
      clearWheelIdleTimer();
      wheelIdleTimer = setTimeout(() => {
        wheelIdleTimer = null;
        if (wheelAccumPx < 0) {
          wheelCooldownEdge = "bottom";
          wheelCooldownUntilMs = performance.now() + WHEEL_COOLDOWN_QUIET_MS;
        } else if (wheelAccumPx > 0) {
          wheelCooldownEdge = "top";
          wheelCooldownUntilMs = performance.now() + WHEEL_COOLDOWN_QUIET_MS;
        }
        springBackToRest();
      }, delayMs);
    }

    resetRubberBandRef.current = resetImmediate;

    function onClickCapture(e: MouseEvent) {
      if (!suppressInnerClickRef.current) return;
      suppressInnerClickRef.current = false;
      clearClickSuppressTimer();
      e.preventDefault();
      e.stopPropagation();
    }

    function onTransitionEnd(e: TransitionEvent) {
      if (e.target !== container || e.propertyName !== "transform") return;
      if (currentOffsetPx === 0 && !isDismissing) {
        clearSpringCleanupTimer();
        container.style.transition = "";
        container.style.transform = "";
        backdrop.style.transition = "";
        backdrop.style.backgroundColor = "";
      }
    }

    function onWheel(e: WheelEvent) {
      if (isDismissing) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      const target = e.target;
      if (!container.contains(target as Node)) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (touchMode === "card") return;

      const deltaY = normalizeWheelDeltaY(e, container);
      if (Math.abs(deltaY) < 1) return;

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

      const now = performance.now();
      const atTop = container.scrollTop <= 0.5;
      const atBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 1;
      const absDeltaY = Math.abs(deltaY);

      if (wheelAccumPx !== 0) {
        const pushingSameEdge =
          (wheelAccumPx > 0 && deltaY < 0 && atTop) ||
          (wheelAccumPx < 0 && deltaY > 0 && atBottom);

        if (!pushingSameEdge) {
          wheelAccumPx = 0;
          wheelPeakAbsDeltaY = 0;
          wheelStartedAtMs = 0;
          wheelCooldownUntilMs = 0;
          wheelCooldownEdge = null;
          clearWheelIdleTimer();
          applyRubberBandTransform(0);
          return;
        }

        if (e.cancelable) e.preventDefault();

        // Ignore decaying trackpad momentum tail and cap total hold time so the
        // modal never gets stuck at the top/bottom waiting for inertia to stop.
        const isTailMomentum =
          absDeltaY < WHEEL_MOMENTUM_MIN_DELTA_PX ||
          absDeltaY < wheelPeakAbsDeltaY * WHEEL_MOMENTUM_DECAY_RATIO;
        const holdElapsed = now - wheelStartedAtMs;

        if (isTailMomentum || holdElapsed >= MAX_WHEEL_HOLD_MS) {
          wheelCooldownEdge = wheelAccumPx < 0 ? "bottom" : "top";
          wheelCooldownUntilMs = now + WHEEL_COOLDOWN_QUIET_MS;
          springBackToRest();
          return;
        }

        wheelPeakAbsDeltaY = Math.max(wheelPeakAbsDeltaY, absDeltaY);
        wheelAccumPx = clamp(
          wheelAccumPx - deltaY,
          -MAX_WHEEL_ACCUM_PX,
          MAX_WHEEL_ACCUM_PX
        );
        applyRubberBandTransform(dampRubberBandOffset(wheelAccumPx));
        scheduleWheelSpringBack(Math.min(WHEEL_IDLE_MS, MAX_WHEEL_HOLD_MS - holdElapsed));
        return;
      }

      const overscrollingTop = atTop && deltaY < 0;
      const overscrollingBottom = atBottom && deltaY > 0;
      if (!overscrollingTop && !overscrollingBottom) {
        wheelCooldownUntilMs = 0;
        wheelCooldownEdge = null;
        return;
      }

      const edge: "top" | "bottom" = overscrollingTop ? "top" : "bottom";

      // Suppress residual inertia from the same flick right after springing back,
      // and keep sliding the cooldown while same-edge momentum events keep arriving
      // so a 2-3s inertia stream stretches once instead of bouncing repeatedly.
      if (now < wheelCooldownUntilMs && wheelCooldownEdge === edge) {
        wheelCooldownUntilMs = now + WHEEL_COOLDOWN_QUIET_MS;
        if (e.cancelable) e.preventDefault();
        return;
      }

      // Skip tiny residual ticks at the edge so they never jitter the modal.
      if (absDeltaY < WHEEL_MOMENTUM_MIN_DELTA_PX) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (e.cancelable) e.preventDefault();
      wheelStartedAtMs = now;
      wheelPeakAbsDeltaY = absDeltaY;
      wheelAccumPx = clamp(-deltaY, -MAX_WHEEL_ACCUM_PX, MAX_WHEEL_ACCUM_PX);
      applyRubberBandTransform(dampRubberBandOffset(wheelAccumPx));
      scheduleWheelSpringBack(WHEEL_IDLE_MS);
    }

    function onTouchStart(e: TouchEvent) {
      if (isDismissing) return;

      if (e.touches.length !== 1) {
        touchMode = "none";
        activeTouchId = null;
        canStartDismiss = false;
        if (isDismissDragging || currentOffsetPx !== 0) {
          springBackToRest(isDismissDragging);
        }
        return;
      }

      const touch = e.touches[0];
      if (!container.contains(e.target as Node)) {
        touchMode = "backdrop";
        activeTouchId = touch.identifier;
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        canStartDismiss = false;
        suppressBackdropClickRef.current = false;
        return;
      }

      suppressBackdropClickRef.current = false;
      suppressInnerClickRef.current = false;
      clearClickSuppressTimer();
      clearWheelIdleTimer();
      wheelAccumPx = 0;
      wheelPeakAbsDeltaY = 0;
      wheelStartedAtMs = 0;
      wheelCooldownUntilMs = 0;
      wheelCooldownEdge = null;

      const now = performance.now();
      touchMode = "card";
      activeTouchId = touch.identifier;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      lastTouchY = touch.clientY;
      lastSampleY = touch.clientY;
      lastSampleTimeMs = now;
      velocityY = 0;
      touchRubberEdge = null;
      isDismissDragging = false;
      touchRubberOriginY = touch.clientY;
      dismissOriginY = touch.clientY;
      scrolledDuringTouch = false;
      wasAtTopOnStart = container.scrollTop <= 1;
      wasAtBottomOnStart =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 1;
      canStartDismiss =
        wasAtTopOnStart && isInsideDismissZone(e.target, container);
    }

    function onTouchMove(e: TouchEvent) {
      if (isDismissing) {
        if (e.cancelable) e.preventDefault();
        return;
      }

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
        canStartDismiss = false;
        if (isDismissDragging || currentOffsetPx !== 0) {
          springBackToRest(isDismissDragging);
        }
        return;
      }

      const touch = findTouchById(e.touches, activeTouchId) ?? e.touches[0];
      const now = performance.now();
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      const stepDy = touch.clientY - lastTouchY;
      lastTouchY = touch.clientY;

      const dt = now - lastSampleTimeMs;
      if (dt > 0) {
        const instantV = (touch.clientY - lastSampleY) / dt;
        velocityY =
          dt > VELOCITY_STALE_MS ? instantV : 0.6 * instantV + 0.4 * velocityY;
        lastSampleY = touch.clientY;
        lastSampleTimeMs = now;
      }

      // Active pull-down-to-dismiss gesture (Spotify / YouTube Music style).
      if (isDismissDragging) {
        if (e.cancelable) e.preventDefault();
        const pullDown = Math.max(0, touch.clientY - dismissOriginY);
        applyDismissTransform(pullDown);
        return;
      }

      // Lock out to horizontal swipe (e.g., DesignImageCarousel) before vertical capture.
      // Wait for TOUCH_DRAG_SLOP_PX so a 1-2px diagonal thumb start on a multi-slide
      // image does not prematurely kill pull-down-to-dismiss.
      if (
        touchRubberEdge === null &&
        Math.abs(dx) >= TOUCH_DRAG_SLOP_PX &&
        Math.abs(dx) > Math.abs(dy) * (canStartDismiss ? 1.15 : 1)
      ) {
        touchMode = "none";
        canStartDismiss = false;
        return;
      }

      // Engage pull-down-to-dismiss when dragging DOWN from the main image / header
      // while the modal starts at scrollTop === 0.
      if (
        canStartDismiss &&
        !scrolledDuringTouch &&
        dy >= DISMISS_ACTIVATE_SLOP_PX &&
        dy >= Math.abs(dx)
      ) {
        isDismissDragging = true;
        dismissOriginY = touchStartY + DISMISS_ACTIVATE_SLOP_PX;
        suppressInnerClickRef.current = true;
        if (e.cancelable) e.preventDefault();
        applyDismissTransform(Math.max(0, touch.clientY - dismissOriginY));
        return;
      }

      if (touchRubberEdge !== null) {
        const pull = touch.clientY - touchRubberOriginY;
        const stillPulling = touchRubberEdge === "top" ? pull > 0 : pull < 0;
        if (stillPulling) {
          if (e.cancelable) e.preventDefault();
          applyRubberBandTransform(dampRubberBandOffset(pull));
        } else {
          touchRubberEdge = null;
          scrolledDuringTouch = true;
          applyRubberBandTransform(0);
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

      // Wait for dismiss slop before triggering top rubber-band on a dismiss zone.
      if (edge === "top" && canStartDismiss && !scrolledDuringTouch) {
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
      applyRubberBandTransform(
        dampRubberBandOffset(touch.clientY - touchRubberOriginY)
      );
    }

    function onTouchEndOrCancel(e: TouchEvent) {
      if (isDismissing) return;

      if (touchMode === "card" && isDismissDragging) {
        const pullDown = Math.max(0, lastTouchY - dismissOriginY);
        const sampleAgeMs = performance.now() - lastSampleTimeMs;
        const effectiveVelocityY =
          sampleAgeMs > VELOCITY_STALE_MS ? 0 : velocityY;
        const shouldDismiss =
          e.type === "touchend" &&
          (pullDown >= DISMISS_DISTANCE_PX ||
            (pullDown >= DISMISS_VELOCITY_MIN_DISTANCE_PX &&
              effectiveVelocityY >= DISMISS_VELOCITY_PX_PER_MS));

        scheduleClearInnerClickSuppress();
        touchMode = "none";
        activeTouchId = null;
        canStartDismiss = false;
        isDismissDragging = false;
        touchRubberEdge = null;

        if (shouldDismiss) {
          dismissWithAnimation();
        } else {
          springBackToRest(true);
        }
        return;
      }

      if (
        touchMode === "card" &&
        (touchRubberEdge !== null || currentOffsetPx !== 0)
      ) {
        springBackToRest();
      }
      touchMode = "none";
      activeTouchId = null;
      canStartDismiss = false;
      touchRubberEdge = null;
    }

    backdrop.addEventListener("wheel", onWheel, { passive: false });
    backdrop.addEventListener("touchstart", onTouchStart, { passive: true });
    backdrop.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEndOrCancel, { passive: true });
    window.addEventListener("touchcancel", onTouchEndOrCancel, {
      passive: true,
    });
    container.addEventListener("click", onClickCapture, true);
    container.addEventListener("transitionend", onTransitionEnd);

    return () => {
      resetRubberBandRef.current = null;
      resetImmediate();
      backdrop.removeEventListener("wheel", onWheel);
      backdrop.removeEventListener("touchstart", onTouchStart);
      backdrop.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEndOrCancel);
      window.removeEventListener("touchcancel", onTouchEndOrCancel);
      container.removeEventListener("click", onClickCapture, true);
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
        className="relative max-h-[92dvh] w-full max-w-6xl overflow-y-auto overscroll-y-contain rounded-2xl border border-border bg-card shadow-soft will-change-transform"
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
