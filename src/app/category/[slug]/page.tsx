import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SITE_CONFIG } from "@/lib/config";

export function generateStaticParams() {
  return SITE_CONFIG.defaultCategories.map((cat) => ({ slug: cat.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cat = SITE_CONFIG.defaultCategories.find((c) => c.slug === slug);
  return {
    title: cat ? cat.name : "Category",
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = SITE_CONFIG.defaultCategories.find((c) => c.slug === slug);
  const title = category ? category.name : slug.replace(/-/g, " ");

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        All designs
      </Link>

      <h1 className="mt-4 font-display text-3xl font-semibold capitalize text-foreground sm:text-5xl">
        {title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Category gallery designs will load dynamically from Supabase + Cloudinary in Phase 5.
      </p>

      <div className="mt-8 rounded-xl border border-border bg-card px-6 py-14 text-center">
        <p className="font-display text-lg font-semibold text-foreground">
          {title} collection ready
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload designs in this category during Phase 4 to populate the masonry feed.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
