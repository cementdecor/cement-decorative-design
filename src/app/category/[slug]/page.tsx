import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { preconnect } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { GalleryFeed } from "@/components/GalleryFeed";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { SITE_CONFIG } from "@/lib/config";
import { DEFAULT_FEED_LIMIT, getCategories, getFeedPage } from "@/lib/feed";
import { DEFAULT_OG_IMAGE, getOgImageDescriptor } from "@/lib/seo";

export const revalidate = 60;

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((cat) => ({ slug: cat.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const normalized = slug.trim().toLowerCase();
  const categories = await getCategories();
  const category = categories.find((c) => c.slug === normalized);

  if (!category) {
    return {
      title: "Category",
      robots: { index: false, follow: false },
    };
  }

  const description = `Browse handcrafted ${category.name.toLowerCase()} by ${SITE_CONFIG.studioName}.`;
  const fullTitle = `${category.name} — ${SITE_CONFIG.studioName}`;
  const ogImage = category.coverPublicId
    ? getOgImageDescriptor(category.coverPublicId, undefined, undefined, category.name)
    : DEFAULT_OG_IMAGE;

  return {
    title: category.name,
    description,
    alternates: {
      canonical: `/category/${category.slug}`,
    },
    openGraph: {
      type: "website",
      locale: "en_IN",
      siteName: SITE_CONFIG.studioName,
      title: fullTitle,
      description,
      url: `/category/${category.slug}`,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [ogImage.url],
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const normalized = slug.trim().toLowerCase();

  // Fetch categories and the first category feed page (with count) in parallel.
  const [categories, initialFeed] = await Promise.all([
    getCategories(),
    getFeedPage({
      categorySlug: normalized,
      limit: DEFAULT_FEED_LIMIT,
      includeTotalCount: true,
    }),
  ]);

  const category = categories.find((c) => c.slug === normalized);
  if (!category) {
    notFound();
  }

  if (initialFeed.items.length > 0 && isCloudinaryConfigured()) {
    preconnect("https://res.cloudinary.com");
  }

  const totalCount = initialFeed.totalCount ?? initialFeed.items.length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        All designs
      </Link>

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-foreground sm:text-5xl">
            {category.name}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {totalCount > 0
              ? `${totalCount} handcrafted design${totalCount === 1 ? "" : "s"} in ${category.name}.`
              : `Handcrafted ${category.name.toLowerCase()} collection.`}
          </p>
        </div>
      </div>

      {/* Category Switcher Pills */}
      {categories.length > 1 && (
        <nav
          aria-label="Design categories"
          className="no-scrollbar mt-6 flex gap-2 overflow-x-auto pb-1"
        >
          <Link
            href="/"
            className="shrink-0 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            All designs
          </Link>
          {categories.map((cat) => {
            const active = cat.slug === category.slug;
            return (
              <Link
                key={cat.id}
                href={`/category/${cat.slug}`}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {cat.name}
              </Link>
            );
          })}
        </nav>
      )}

      <section className="mt-8" aria-labelledby="latest-designs-heading">
        <GalleryFeed
          initialItems={initialFeed.items}
          initialNextCursor={initialFeed.nextCursor}
          categorySlug={category.slug}
          categoryName={category.name}
        />
      </section>
    </main>
  );
}
