import {
  getDetailUrl,
  getFeedThumbUrl,
  getHdUrl,
  getOgImageUrl,
  isCloudinaryConfigured,
  isValidCloudinaryPublicId,
} from "./cloudinary";

export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 2000;
export const MAX_CATEGORY_NAME_LENGTH = 80;
export const MAX_CATEGORY_SLUG_LENGTH = 80;
export const MAX_IMAGE_DIMENSION = 10000;
export const MAX_TAGS_COUNT = 30;
export const MAX_TAG_LENGTH = 40;
export const MAX_COMMENT_LENGTH = 500;
export const MAX_FEEDBACK_LENGTH = 1000;
export const MAX_SLIDES_PER_DESIGN = 10;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function isValidCategorySlug(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= MAX_CATEGORY_SLUG_LENGTH &&
    CATEGORY_SLUG_PATTERN.test(trimmed)
  );
}

export function slugifyCategoryName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_CATEGORY_SLUG_LENGTH);
}

/**
 * Normalizes comma-separated tags or a tag array to lowercase, trimmed, unique, sorted strings.
 * Mirrors the Postgres `normalize_image_tags()` trigger.
 */
export function normalizeTags(raw: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw.split(",");
  const unique = new Set<string>();

  for (const part of parts) {
    const cleaned = part
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .slice(0, MAX_TAG_LENGTH);

    if (cleaned) {
      unique.add(cleaned);
      if (unique.size >= MAX_TAGS_COUNT) break;
    }
  }

  return Array.from(unique).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function formatAdminDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);

  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

function buildSafeCloudinaryUrl(
  publicId: string | null | undefined,
  builder: (id: string) => string
): string | null {
  if (!publicId || !isCloudinaryConfigured()) return null;
  if (!isValidCloudinaryPublicId(publicId)) return null;
  try {
    return builder(publicId);
  } catch {
    return null;
  }
}

export function safeFeedThumbUrl(
  publicId: string | null | undefined
): string | null {
  return buildSafeCloudinaryUrl(publicId, getFeedThumbUrl);
}

export function safeDetailUrl(
  publicId: string | null | undefined
): string | null {
  return buildSafeCloudinaryUrl(publicId, getDetailUrl);
}

export function safeHdUrl(
  publicId: string | null | undefined
): string | null {
  return buildSafeCloudinaryUrl(publicId, getHdUrl);
}

export function safeOgImageUrl(
  publicId: string | null | undefined
): string | null {
  return buildSafeCloudinaryUrl(publicId, getOgImageUrl);
}

export interface RawSlideMappingRow {
  id: string;
  image_id?: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  sort_order: number;
  created_at?: string;
}

export interface MappedAdminSlide {
  id: string;
  imageId?: string;
  cloudinaryPublicId: string;
  thumbUrl: string | null;
  width: number;
  height: number;
  sortOrder: number;
  createdAt?: string;
}

export function safeSlideMapping(row: RawSlideMappingRow): MappedAdminSlide {
  return {
    id: row.id,
    ...(row.image_id ? { imageId: row.image_id } : {}),
    cloudinaryPublicId: row.cloudinary_public_id,
    thumbUrl: safeFeedThumbUrl(row.cloudinary_public_id),
    width: row.width,
    height: row.height,
    sortOrder: row.sort_order,
    ...(row.created_at ? { createdAt: row.created_at } : {}),
  };
}
