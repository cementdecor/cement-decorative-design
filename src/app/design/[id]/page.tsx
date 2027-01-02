import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { preconnect } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { DesignDetailContent } from "@/components/DesignDetailContent";
import { JsonLd } from "@/components/JsonLd";
import { isValidUuid } from "@/lib/admin-helpers";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { SITE_CONFIG } from "@/lib/config";
import {
  DEFAULT_SIMILAR_LIMIT,
  getCommentsEnabled,
  getDesignById,
  getPublicComments,
  getSimilarDesigns,
  getSitemapDesigns,
} from "@/lib/feed";
import { buildDesignJsonLd, getOgImageDescriptor } from "@/lib/seo";

export const revalidate = 86400;
export const dynamicParams = true;

const STATIC_PRERENDER_DESIGN_LIMIT = 20;

export async function generateStaticParams() {
  const designs = await getSitemapDesigns();
  return designs
    .slice(0, STATIC_PRERENDER_DESIGN_LIMIT)
    .map((item) => ({ id: item.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const design = await getDesignById(id);
  if (!design) {
    notFound();
  }

  const title = design.title || design.categoryName;
  const fullTitle = `${title} — ${SITE_CONFIG.studioName}`;
  const description =
    design.description ||
    `Handcrafted ${design.categoryName.toLowerCase()} by ${SITE_CONFIG.studioName}.`;
  const ogImage = getOgImageDescriptor(
    design.cloudinaryPublicId,
    design.width,
    design.height,
    title
  );

  return {
    title,
    description,
    alternates: {
      canonical: `/design/${design.id}`,
    },
    openGraph: {
      type: "website",
      locale: "en_IN",
      siteName: SITE_CONFIG.studioName,
      title: fullTitle,
      description,
      url: `/design/${design.id}`,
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

export default async function DesignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const [design, similarBatch, commentsEnabled, comments] = await Promise.all([
    getDesignById(id),
    getSimilarDesigns(id, { limit: DEFAULT_SIMILAR_LIMIT }),
    getCommentsEnabled(),
    getPublicComments(id),
  ]);

  if (!design) {
    notFound();
  }

  if (isCloudinaryConfigured()) {
    preconnect("https://res.cloudinary.com");
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <JsonLd data={buildDesignJsonLd(design)} />
      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-medium transition hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          All designs
        </Link>
        {design.categorySlug && (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/category/${design.categorySlug}`}
              className="font-medium transition hover:text-foreground"
            >
              {design.categoryName}
            </Link>
          </>
        )}
      </div>

      <DesignDetailContent
        design={design}
        commentsEnabled={commentsEnabled}
        initialComments={commentsEnabled ? comments : []}
        initialSimilar={similarBatch?.items ?? []}
        initialSimilarHasMore={similarBatch?.hasMore ?? false}
      />
    </main>
  );
}
