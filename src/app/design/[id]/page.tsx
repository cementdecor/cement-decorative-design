import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DesignDetailContent } from "@/components/DesignDetailContent";
import { isValidUuid } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import {
  DEFAULT_SIMILAR_LIMIT,
  getDesignById,
  getPublicComments,
  getSimilarDesigns,
} from "@/lib/feed";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return { title: "Design not found" };
  }

  const design = await getDesignById(id);
  if (!design) {
    return { title: "Design not found" };
  }

  const title = design.title || design.categoryName;
  const description =
    design.description ||
    `Handcrafted ${design.categoryName.toLowerCase()} by ${SITE_CONFIG.studioName}.`;

  return {
    title,
    description,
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

  const [design, similar, comments] = await Promise.all([
    getDesignById(id),
    getSimilarDesigns(id, DEFAULT_SIMILAR_LIMIT),
    getPublicComments(id),
  ]);

  if (!design) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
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
        mode="page"
        initialComments={comments}
        initialSimilar={similar ?? []}
      />
    </main>
  );
}
