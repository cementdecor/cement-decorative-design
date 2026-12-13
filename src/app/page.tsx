import Link from "next/link";
import { ArrowDown, MessageCircle } from "lucide-react";
import { BrowseCategoriesPreview } from "@/components/BrowseCategoriesPreview";
import { SITE_CONFIG } from "@/lib/config";

const MASONRY_SLOTS = [
  {
    id: "slot-1",
    title: "Mural work preview",
    category: "Mural Art",
    aspect: "aspect-[4/3]",
  },
  {
    id: "slot-2",
    title: "Ceiling medallion preview",
    category: "Ceiling Design",
    aspect: "aspect-[5/4]",
  },
  {
    id: "slot-3",
    title: "Carved pillar preview",
    category: "Pillar Design",
    aspect: "aspect-[3/4]",
  },
  {
    id: "slot-4",
    title: "Front elevation preview",
    category: "Elevation Design",
    aspect: "aspect-[4/5]",
  },
  {
    id: "slot-5",
    title: "Wall relief preview",
    category: "Wall Design",
    aspect: "aspect-[3/4]",
  },
  {
    id: "slot-6",
    title: "Floral cornice preview",
    category: "Ceiling Design",
    aspect: "aspect-square",
  },
  {
    id: "slot-7",
    title: "Arch pillar preview",
    category: "Pillar Design",
    aspect: "aspect-[4/5]",
  },
  {
    id: "slot-8",
    title: "Façade molding preview",
    category: "Elevation Design",
    aspect: "aspect-[3/4]",
  },
];

export default function HomePage() {
  return (
    <main className="w-full overflow-x-clip">
      {/* Split Architectural Hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pt-10 pb-4 sm:px-6 sm:pt-16 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {SITE_CONFIG.studioName}
          </p>
          <h1 className="mt-4 font-display text-[2.5rem] leading-[1.05] font-semibold text-foreground sm:text-6xl">
            Plain cement, shaped into something worth looking up at.
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
            Ceilings, pillars, walls, murals and elevations — carved and moulded by hand, on site.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#galleryStart"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
            >
              See the designs
              <ArrowDown className="size-4" />
            </a>
            <Link
              href="/contact"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-input bg-background px-6 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
            >
              <MessageCircle className="size-4" />
              Get in touch
            </Link>
          </div>

          <dl className="mt-10 flex flex-wrap gap-8 border-t border-border pt-6 sm:gap-10">
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">—</dd>
              <dt className="mt-1 text-sm text-muted-foreground">designs to browse</dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {SITE_CONFIG.artisan.experienceStat}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">years experience</dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {SITE_CONFIG.defaultCategories.length}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">kinds of work</dt>
            </div>
          </dl>
        </div>

        {/* 3-Frame Hero Collage Layout */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="col-span-2 flex aspect-[16/10] w-full items-end rounded-xl border border-border/70 bg-gradient-to-br from-[#eceae6] to-[#dedbd4] p-4 shadow-soft">
            <span className="rounded-full bg-card/85 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
              Featured Mural · Uploads in Phase 4
            </span>
          </div>
          <div className="flex aspect-[5/4] w-full items-end rounded-xl border border-border/70 bg-gradient-to-br from-[#efede9] to-[#e1ded7] p-3 shadow-soft">
            <span className="rounded-full bg-card/85 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground backdrop-blur-xs">
              Ceiling Work
            </span>
          </div>
          <div className="flex aspect-[5/4] w-full items-end rounded-xl border border-border/70 bg-gradient-to-br from-[#eae8e3] to-[#dcd9d1] p-3 shadow-soft">
            <span className="rounded-full bg-card/85 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground backdrop-blur-xs">
              Pillar Craft
            </span>
          </div>
        </div>
      </section>

      {/* Main Content Sections */}
      <div className="mx-auto max-w-7xl space-y-20 px-4 pt-16 sm:px-6 sm:pt-20">
        <BrowseCategoriesPreview />

        {/* Masonry Design Feed */}
        <section id="galleryStart" aria-labelledby="latest-designs-heading">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="latest-designs-heading"
              className="font-display text-2xl font-semibold text-foreground sm:text-3xl"
            >
              Latest designs
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Masonry gallery layout — live Cloudinary photos connect in Phases 4–5
            </p>
          </div>

          <div className="columns-2 gap-3 sm:gap-4 lg:columns-4">
            {MASONRY_SLOTS.map((item) => (
              <article key={item.id} className="group mb-5 break-inside-avoid sm:mb-6">
                <div className="relative overflow-hidden rounded-xl bg-muted">
                  <div
                    className={`w-full ${item.aspect} bg-gradient-to-br from-[#efefef] to-[#e3e1dc] transition duration-500 group-hover:scale-[1.03]`}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-3 rounded-lg border border-black/[0.05]"
                  />
                </div>

                <div className="px-1 pt-2.5 pb-1">
                  <h3 className="font-sans text-sm leading-snug font-semibold tracking-normal text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.category}</p>
                </div>
              </article>
            ))}
          </div>

          <p className="mt-12 text-center text-sm text-muted-foreground">
            Live studio designs will appear here once connected in Phases 2–5.
          </p>
        </section>
      </div>
    </main>
  );
}
