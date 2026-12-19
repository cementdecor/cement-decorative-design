"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface CategoryPill {
  id: string;
  name: string;
  slug: string;
}

interface CategoryPillsNavProps {
  categories: CategoryPill[];
  activeSlug: string;
}

interface IndicatorState {
  left: number;
  width: number;
  animate: boolean;
}

interface PersistedNavState {
  scrollLeft: number;
  activeLeft: number;
  activeWidth: number;
  navWidth: number;
  activeSlug: string;
}

// Survives client-side route transitions between /category/[slug] pages so the
// pill bar animates smoothly from the previous scroll/selection state instead
// of snapping from 0.
let persistedNavState: PersistedNavState | null = null;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clampScrollLeft(el: HTMLElement, target: number): number {
  const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
  return Math.min(maxScrollLeft, Math.max(0, target));
}

function getCenteredScrollLeft(navEl: HTMLElement, activeEl: HTMLElement): number {
  const raw =
    activeEl.offsetLeft - (navEl.clientWidth - activeEl.offsetWidth) / 2;
  return clampScrollLeft(navEl, raw);
}

export function CategoryPillsNav({
  categories,
  activeSlug,
}: CategoryPillsNavProps) {
  const navRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const [indicator, setIndicator] = useState<IndicatorState | null>(null);
  const [awaitingGlide, setAwaitingGlide] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const navEl = navRef.current;
    const activeEl = activeRef.current;
    if (!navEl || !activeEl) return;

    const reduceMotion = prefersReducedMotion();
    const prev = persistedNavState;
    const nextLeft = activeEl.offsetLeft;
    const nextWidth = activeEl.offsetWidth;
    const navWidth = navEl.clientWidth;
    const targetScrollLeft = getCenteredScrollLeft(navEl, activeEl);

    const canAnimateFromPrev =
      !reduceMotion &&
      prev !== null &&
      prev.activeSlug !== activeSlug &&
      Math.abs(prev.navWidth - navWidth) < 4;

    if (canAnimateFromPrev && prev) {
      // Restore the exact previous scroll offset and pill position before the
      // browser paints, then glide both smoothly to the new active category.
      navEl.scrollLeft = clampScrollLeft(navEl, prev.scrollLeft);
      setAwaitingGlide(true);
      setIndicator({
        left: prev.activeLeft,
        width: prev.activeWidth,
        animate: false,
      });

      let raf1 = 0;
      let raf2 = 0;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setAwaitingGlide(false);
          setIndicator({
            left: nextLeft,
            width: nextWidth,
            animate: true,
          });
          navEl.scrollTo({
            left: targetScrollLeft,
            behavior: "smooth",
          });
        });
      });

      persistedNavState = {
        scrollLeft: targetScrollLeft,
        activeLeft: nextLeft,
        activeWidth: nextWidth,
        navWidth,
        activeSlug,
      };

      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    // Initial load, resize mismatch, or reduced motion: snap cleanly with no fly-in.
    setAwaitingGlide(false);
    setIndicator({
      left: nextLeft,
      width: nextWidth,
      animate: false,
    });

    if (reduceMotion || prev === null) {
      navEl.scrollTo({
        left: targetScrollLeft,
        behavior: "instant",
      });
    } else {
      navEl.scrollLeft = clampScrollLeft(navEl, prev.scrollLeft);
      const raf = requestAnimationFrame(() => {
        navEl.scrollTo({
          left: targetScrollLeft,
          behavior: "smooth",
        });
      });
      persistedNavState = {
        scrollLeft: targetScrollLeft,
        activeLeft: nextLeft,
        activeWidth: nextWidth,
        navWidth,
        activeSlug,
      };
      return () => cancelAnimationFrame(raf);
    }

    persistedNavState = {
      scrollLeft: targetScrollLeft,
      activeLeft: nextLeft,
      activeWidth: nextWidth,
      navWidth,
      activeSlug,
    };
  }, [activeSlug, categories.length]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === "undefined") return;

    let lastWidth = navEl.clientWidth;

    const handleResize = () => {
      const currentWidth = navEl.clientWidth;
      if (Math.abs(currentWidth - lastWidth) < 1) return;
      lastWidth = currentWidth;

      const activeEl = activeRef.current;
      if (!activeEl) return;
      const left = activeEl.offsetLeft;
      const width = activeEl.offsetWidth;
      setIndicator({ left, width, animate: false });
      const targetScrollLeft = getCenteredScrollLeft(navEl, activeEl);
      persistedNavState = {
        scrollLeft: navEl.scrollLeft || targetScrollLeft,
        activeLeft: left,
        activeWidth: width,
        navWidth: currentWidth,
        activeSlug,
      };
    };

    const observer = new ResizeObserver(handleResize);
    observer.observe(navEl);
    return () => observer.disconnect();
  }, [activeSlug]);

  function handleScroll() {
    const navEl = navRef.current;
    if (!navEl || !persistedNavState) return;
    persistedNavState = {
      ...persistedNavState,
      scrollLeft: navEl.scrollLeft,
      navWidth: navEl.clientWidth,
    };
  }

  function captureCurrentState() {
    const navEl = navRef.current;
    const activeEl = activeRef.current;
    if (!navEl || !activeEl) return;
    persistedNavState = {
      scrollLeft: navEl.scrollLeft,
      activeLeft: activeEl.offsetLeft,
      activeWidth: activeEl.offsetWidth,
      navWidth: navEl.clientWidth,
      activeSlug,
    };
  }

  if (categories.length <= 1) return null;

  return (
    <nav
      ref={navRef}
      onScroll={handleScroll}
      aria-label="Design categories"
      className="no-scrollbar relative mt-6 flex gap-2 overflow-x-auto pb-1"
    >
      {indicator && (
        <span
          aria-hidden="true"
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.left}px, 0, 0)`,
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          }}
          className={`pointer-events-none absolute top-0 left-0 z-0 h-9 rounded-full bg-primary shadow-xs ${
            indicator.animate
              ? "transition-[transform,width] duration-300"
              : "transition-none"
          }`}
        />
      )}

      <Link
        href="/"
        onClick={captureCurrentState}
        className="relative z-10 inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-200 hover:bg-accent hover:text-foreground"
      >
        All designs
      </Link>

      {categories.map((cat) => {
        const active = cat.slug === activeSlug;
        return (
          <Link
            key={cat.id}
            ref={active ? activeRef : undefined}
            href={`/category/${cat.slug}`}
            prefetch={false}
            onClick={captureCurrentState}
            aria-current={active ? "page" : undefined}
            className={`relative z-10 inline-flex h-9 shrink-0 items-center rounded-full border px-4 py-1.5 text-xs font-medium transition-colors duration-200 ${
              active
                ? indicator
                  ? awaitingGlide
                    ? "border-transparent bg-transparent text-foreground"
                    : indicator.animate
                      ? "border-transparent bg-transparent text-primary-foreground delay-75"
                      : "border-transparent bg-transparent text-primary-foreground"
                  : "border-transparent bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {cat.name}
          </Link>
        );
      })}
    </nav>
  );
}
