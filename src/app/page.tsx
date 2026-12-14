import type { Metadata } from "next";
import Link from "next/link";
import { preconnect } from "react-dom";
import { ArrowDown, MessageCircle } from "lucide-react";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { CategoryCarousel } from "@/components/CategoryCarousel";
import { GalleryFeed } from "@/components/GalleryFeed";
import { JsonLd } from "@/components/JsonLd";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { safeHdUrl } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import {
  DEFAULT_FEED_LIMIT,
  getBeforeAfterShowcase,
  getCategories,
  getFeedPage,
  getSiteStats,
  type FeedImageItem,
} from "@/lib/feed";
import {
  DEFAULT_OG_IMAGE,
  buildLocalBusinessJsonLd,
  getOgImageDescriptor,
} from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const initialFeed = await getFeedPage({ limit: DEFAULT_FEED_LIMIT });
  const leadItem = pickHeroShowcase(initialFeed.items)[0];
  const ogImage = leadItem
    ? getOgImageDescriptor(
        leadItem.cloudinaryPublicId,
        leadItem.width,
        leadItem.height,
        leadItem.title || SITE_CONFIG.studioName
      )
    : DEFAULT_OG_IMAGE;

  const title = `${SITE_CONFIG.studioName} — Ceilings, pillars, walls, murals & elevations`;

  return {
    alternates: {
      canonical: "/",
    },
    openGraph: {
      type: "website",
      locale: "en_IN",
      siteName: SITE_CONFIG.studioName,
      title,
      description: SITE_CONFIG.tagline,
      url: "/",
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: SITE_CONFIG.tagline,
      images: [ogImage.url],
    },
  };
}

const HERO_FALLBACK_FRAMES = [
  {
    label: "Featured Craft",
    gradient: "from-[#eceae6] to-[#dedbd4]",
  },
  {
    label: "Ceiling Work",
    gradient: "from-[#efede9] to-[#e1ded7]",
  },
  {
    label: "Pillar Craft",
    gradient: "from-[#eae8e3] to-[#dcd9d1]",
  },
] as const;

function pickHeroShowcase(items: FeedImageItem[]): FeedImageItem[] {
  const withThumbs = items.filter((item) => item.thumbUrl !== null);
  const picked: FeedImageItem[] = [];
  const seenCategories = new Set<string>();

  // Prefer variety across categories first, then fill from latest items.
  for (const item of withThumbs) {
    if (!seenCategories.has(item.categoryId)) {
      picked.push(item);
      seenCategories.add(item.categoryId);
      if (picked.length === 3) return picked;
    }
  }

  for (const item of withThumbs) {
    if (!picked.some((p) => p.id === item.id)) {
      picked.push(item);
      if (picked.length === 3) return picked;
    }
  }

  return picked;
}

export default async function HomePage() {
  const [stats, categories, beforeAfter, initialFeed] = await Promise.all([
    getSiteStats(),
    getCategories(),
    getBeforeAfterShowcase(),
    getFeedPage({ limit: DEFAULT_FEED_LIMIT }),
  ]);

  const heroItems = pickHeroShowcase(initialFeed.items);

  if (heroItems.length > 0 && isCloudinaryConfigured()) {
    preconnect("https://res.cloudinary.com");
  }

  return (
    <main className="w-full overflow-x-clip">
      <JsonLd data={buildLocalBusinessJsonLd(categories)} />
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

          <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-border pt-6 sm:grid-cols-4 sm:gap-6">
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {stats.totalDesigns}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">
                designs to browse
              </dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {SITE_CONFIG.artisan.experienceStat}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">
                years experience
              </dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {stats.totalCategories}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">
                kinds of work
              </dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-semibold text-foreground">
                {stats.totalAppreciations}
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">
                appreciations
              </dt>
            </div>
          </dl>
        </div>

        {/* 3-Frame Hero Collage Layout */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {([0, 1, 2] as const).map((slotIndex) => {
            const item = heroItems[slotIndex];
            const fallback = HERO_FALLBACK_FRAMES[slotIndex];
            const isPrimary = slotIndex === 0;
            const aspectClass = isPrimary
              ? "col-span-2 aspect-[16/10]"
              : "aspect-[5/4]";
            const heroImageUrl = item
              ? (safeHdUrl(item.cloudinaryPublicId) ?? item.thumbUrl)
              : null;

            if (item && heroImageUrl) {
              const badgeContent = item.title
                ? `${item.categoryName} · ${item.title}`
                : item.categoryName;

              return (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={
                    item.categorySlug
                      ? `/category/${item.categorySlug}`
                      : "#galleryStart"
                  }
                  className={`group relative ${aspectClass} w-full overflow-hidden rounded-xl border border-border/70 bg-muted shadow-soft`}
                >
                  <img
                    src={heroImageUrl}
                    alt={item.title || `${item.categoryName} showcase`}
                    width={item.width}
                    height={item.height}
                    fetchPriority={isPrimary ? "high" : undefined}
                    decoding="async"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/[0.06]"
                  />
                  <span
                    className={`absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-card/90 font-medium text-foreground backdrop-blur-xs ${
                      isPrimary
                        ? "px-3 py-1 text-xs"
                        : "px-2.5 py-0.5 text-[11px]"
                    }`}
                  >
                    {badgeContent}
                  </span>
                </Link>
              );
            }

            return (
              <div
                key={fallback.label}
                className={`${aspectClass} flex w-full items-end rounded-xl border border-border/70 bg-gradient-to-br ${fallback.gradient} ${
                  isPrimary ? "p-4" : "p-3"
                } shadow-soft`}
              >
                <span
                  className={`rounded-full bg-card/85 font-medium text-muted-foreground backdrop-blur-xs ${
                    isPrimary
                      ? "px-3 py-1 text-xs"
                      : "px-2.5 py-0.5 text-[11px]"
                  }`}
                >
                  {fallback.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Content Sections */}
      <div className="mx-auto max-w-7xl space-y-20 px-4 pt-16 sm:px-6 sm:pt-20">
        <CategoryCarousel categories={categories} />

        {/* Before & After Comparison (hidden when unset) */}
        <BeforeAfterSlider showcase={beforeAfter} />

        {/* Masonry Design Feed */}
        <section
          id="galleryStart"
          aria-labelledby="latest-designs-heading"
          className="scroll-mt-24"
        >
          <GalleryFeed
            initialItems={initialFeed.items}
            initialNextCursor={initialFeed.nextCursor}
            enableSearchListener
            headingTitle="Latest designs"
          />
        </section>
      </div>
    </main>
  );
}
