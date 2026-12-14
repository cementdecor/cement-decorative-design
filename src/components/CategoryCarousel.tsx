"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { FeedCategory } from "@/lib/feed";

const CATEGORY_SURFACES = [
  "from-[#eae8e4] to-[#d9d6cf]",
  "from-[#eceae6] to-[#dad7d0]",
  "from-[#e8e6e1] to-[#d5d2ca]",
  "from-[#ebe9e5] to-[#d7d4cd]",
  "from-[#e9e7e2] to-[#d6d3cb]",
];

interface CategoryCarouselProps {
  categories: FeedCategory[];
}

export function CategoryCarousel({ categories }: CategoryCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener("resize", updateScrollButtons);
    return () => window.removeEventListener("resize", updateScrollButtons);
  }, [categories.length, updateScrollButtons]);

  function scrollByCard(direction: -1 | 1) {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 300, behavior: "smooth" });
  }

  if (categories.length === 0) return null;

  return (
    <section id="categories" aria-labelledby="browse-by-type-heading">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h2
          id="browse-by-type-heading"
          className="font-display text-2xl font-semibold text-foreground sm:text-3xl"
        >
          Browse by type
        </h2>

        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            disabled={!canScrollLeft}
            aria-label="Scroll categories left"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-default disabled:opacity-40"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            disabled={!canScrollRight}
            aria-label="Scroll categories right"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-default disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <ul
        ref={trackRef}
        onScroll={updateScrollButtons}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6"
      >
        {categories.map((cat, idx) => (
          <li key={cat.id} className="w-[62%] shrink-0 snap-start sm:w-64">
            <Link
              href={`/category/${cat.slug}`}
              prefetch={false}
              className="group relative block aspect-[4/5] overflow-hidden rounded-xl bg-muted shadow-soft"
            >
              {cat.coverThumbUrl ? (
                <img
                  src={cat.coverThumbUrl}
                  alt={`${cat.name} designs`}
                  width={480}
                  height={600}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              ) : (
                <>
                  <div
                    className={`h-full w-full bg-gradient-to-br ${
                      CATEGORY_SURFACES[idx % CATEGORY_SURFACES.length]
                    } transition duration-500 group-hover:scale-105`}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-4 rounded-lg border border-black/[0.06]"
                  />
                </>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-scrim via-scrim/45 to-transparent p-4 pt-16 text-on-scrim">
                <p className="font-display text-xl leading-tight font-semibold">
                  {cat.name}
                </p>
                <p className="mt-0.5 text-xs opacity-85">View designs</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
