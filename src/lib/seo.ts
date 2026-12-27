import { safeOgImageUrl } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import type { DesignDetailItem, FeedImageItem } from "@/lib/feed";

const OG_MAX_WIDTH = 1200;

export interface OgImageDescriptor {
  url: string;
  width: number;
  height: number;
  alt: string;
  type: string;
}

export const DEFAULT_OG_IMAGE: OgImageDescriptor = {
  url: "/assets/logo.png",
  width: 499,
  height: 500,
  alt: SITE_CONFIG.studioName,
  type: "image/png",
};

/**
 * Computes OpenGraph dimensions matching Cloudinary's `w_1200,c_limit,f_jpg,q_auto` transform.
 */
export function getOgImageDescriptor(
  publicId: string | null | undefined,
  width?: number | null,
  height?: number | null,
  alt: string = SITE_CONFIG.studioName
): OgImageDescriptor {
  const ogUrl = safeOgImageUrl(publicId);
  if (!ogUrl) {
    return {
      ...DEFAULT_OG_IMAGE,
      alt,
    };
  }

  const safeW = width && width > 0 ? Math.round(width) : OG_MAX_WIDTH;
  const safeH = height && height > 0 ? Math.round(height) : 900;

  if (safeW > OG_MAX_WIDTH) {
    return {
      url: ogUrl,
      width: OG_MAX_WIDTH,
      height: Math.max(1, Math.round((safeH * OG_MAX_WIDTH) / safeW)),
      alt,
      type: "image/jpeg",
    };
  }

  return {
    url: ogUrl,
    width: safeW,
    height: safeH,
    alt,
    type: "image/jpeg",
  };
}

/**
 * Builds Schema.org `LocalBusiness` JSON-LD strictly from verified studio configuration.
 */
export function buildLocalBusinessJsonLd(
  categories: readonly { name: string }[] = SITE_CONFIG.defaultCategories
): Record<string, unknown> {
  const sameAs = [
    SITE_CONFIG.contact.instagramUrl,
    SITE_CONFIG.contact.facebookUrl,
  ].filter((url): url is string => Boolean(url));

  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${SITE_CONFIG.siteUrl}/#business`,
    name: SITE_CONFIG.studioName,
    description: SITE_CONFIG.tagline,
    url: SITE_CONFIG.siteUrl,
    image: `${SITE_CONFIG.siteUrl}/assets/logo.png`,
    logo: `${SITE_CONFIG.siteUrl}/assets/logo.png`,
    telephone: `+${SITE_CONFIG.contact.whatsappNumber}`,
    email: SITE_CONFIG.contact.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: SITE_CONFIG.contact.address,
      addressCountry: "IN",
    },
    founder: {
      "@type": "Person",
      name: SITE_CONFIG.artisan.name,
    },
    knowsAbout: categories.map((cat) => cat.name),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/**
 * Builds Schema.org `VisualArtwork` JSON-LD for individual `/design/[id]` pages.
 */
export function buildDesignJsonLd(
  design: FeedImageItem | DesignDetailItem
): Record<string, unknown> {
  const title = design.title || design.categoryName;
  const description =
    design.description ||
    `Handcrafted ${design.categoryName.toLowerCase()} by ${SITE_CONFIG.studioName}.`;
  const primaryImageUrl =
    safeOgImageUrl(design.cloudinaryPublicId) ??
    `${SITE_CONFIG.siteUrl}/assets/logo.png`;

  const slideOgUrls =
    "slides" in design && Array.isArray(design.slides) && design.slides.length > 1
      ? design.slides
          .map((s) => safeOgImageUrl(s.cloudinaryPublicId))
          .filter((url): url is string => Boolean(url))
      : [];

  return {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    name: title,
    description,
    url: `${SITE_CONFIG.siteUrl}/design/${design.id}`,
    image: slideOgUrls.length > 1 ? slideOgUrls : primaryImageUrl,
    artform: design.categoryName,
    artMedium: "Decorative cement",
    datePublished: design.createdAt,
    creator: {
      "@type": "LocalBusiness",
      "@id": `${SITE_CONFIG.siteUrl}/#business`,
      name: SITE_CONFIG.studioName,
      url: SITE_CONFIG.siteUrl,
    },
    ...(design.tags.length > 0 ? { keywords: design.tags.join(", ") } : {}),
  };
}
