"use client";

import Link from "next/link";
import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SITE_CONFIG } from "@/lib/config";

const CATEGORY_SURFACES = [
  "from-[#eae8e4] to-[#d9d6cf]",
  "from-[#eceae6] to-[#dad7d0]",
  "from-[#e8e6e1] to-[#d5d2ca]",
  "from-[#ebe9e5] to-[#d7d4cd]",
  "from-[#e9e7e2] to-[#d6d3cb]",
];

export function BrowseCategoriesPreview() {
  const trackRef = useRef<HTMLUListElement>(null);

  function scrollByCard(direction: -1 | 1) {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 300, behavior: "smooth" });
  }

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
            aria-label="Scroll categories left"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground shadow-2xs transition hover:bg-accent"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Scroll categories right"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground shadow-2xs transition hover:bg-accent"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <ul
        ref={trackRef}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6"
      >
        {SITE_CONFIG.defaultCategories.map((cat, idx) => (
          <li key={cat.slug} className="w-[62%] shrink-0 snap-start sm:w-64">
            <Link
              href={`/category/${cat.slug}`}
              className="group relative block aspect-[4/5] overflow-hidden rounded-xl bg-muted shadow-soft"
            >
              <div
                className={`h-full w-full bg-gradient-to-br ${
                  CATEGORY_SURFACES[idx % CATEGORY_SURFACES.length]
                } transition duration-500 group-hover:scale-105`}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-4 rounded-lg border border-black/[0.06]"
              />
              <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-scrim to-transparent p-4 pt-16 text-on-scrim">
                <p className="font-display text-xl leading-tight font-semibold">{cat.name}</p>
                <p className="mt-0.5 text-xs opacity-85">View designs</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
