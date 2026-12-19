import type { MetadataRoute } from "next";
import { safeOgImageUrl } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import { getCategories, getSitemapDesigns } from "@/lib/feed";

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_CONFIG.siteUrl;
  const [categories, designs] = await Promise.all([
    getCategories(),
    getSitemapDesigns(),
  ]);

  const latestDesignDate =
    designs[0]?.createdAt && !Number.isNaN(Date.parse(designs[0].createdAt))
      ? new Date(designs[0].createdAt)
      : undefined;

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      ...(latestDesignDate ? { lastModified: latestDesignDate } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}/contact`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/privacy`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  const categoryEntries: MetadataRoute.Sitemap = categories.map((cat) => {
    const coverOgUrl = safeOgImageUrl(cat.coverPublicId);
    return {
      url: `${baseUrl}/category/${cat.slug}`,
      changeFrequency: "weekly",
      priority: 0.8,
      ...(coverOgUrl ? { images: [coverOgUrl] } : {}),
    };
  });

  const designEntries: MetadataRoute.Sitemap = designs.map((design) => {
    const hasValidDate = !Number.isNaN(Date.parse(design.createdAt));
    return {
      url: `${baseUrl}/design/${design.id}`,
      ...(hasValidDate ? { lastModified: new Date(design.createdAt) } : {}),
      changeFrequency: "monthly",
      priority: 0.7,
      ...(design.ogImageUrl ? { images: [design.ogImageUrl] } : {}),
    };
  });

  return [...staticEntries, ...categoryEntries, ...designEntries];
}
