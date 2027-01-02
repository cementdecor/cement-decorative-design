"use server";

import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminDesignSlide } from "@/components/admin/types";
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGE_DIMENSION,
  MAX_SLIDES_PER_DESIGN,
  MAX_TITLE_LENGTH,
  isValidCategorySlug,
  isValidUuid,
  normalizeTags,
  safeFeedThumbUrl,
} from "@/lib/admin-helpers";
import { isStudioCloudinaryPublicId } from "@/lib/cloudinary";
import {
  CloudinaryConfigError,
  deleteCloudinaryImage,
} from "@/lib/cloudinary.server";
import { CATALOG_CACHE_TAG, FEED_CACHE_TAGS } from "@/lib/feed";
import { purgePages, purgePublicApi } from "@/lib/purge-pages";
import { verifyAdminAccess } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type AdminActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

export interface SlideUploadInput {
  cloudinaryPublicId: string;
  width: number;
  height: number;
}

export interface CreateImageInput {
  slides: SlideUploadInput[];
  title: string;
  description: string;
  categoryId: string;
  tags: string;
  isFeatured?: boolean;
}

export interface UpdateImageInput {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  tags: string;
  isFeatured?: boolean;
}

export interface CreateCategoryInput {
  name: string;
  slug: string;
}

export interface SaveBeforeAfterInput {
  beforePublicId: string;
  beforeWidth: number;
  beforeHeight: number;
  afterImageId: string;
}

export interface SaveHeroShowcaseInput {
  slot1Id: string | null;
  slot2Id: string | null;
  slot3Id: string | null;
}

async function requireAdminAction(): Promise<
  | { ok: true; supabase: SupabaseClient<Database>; userId: string }
  | { ok: false; error: string }
> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { ok: false, error: "Authentication service is not configured." };
  }

  const supabase = await createClient();
  const auth = await verifyAdminAccess(supabase);
  if (!auth.ok) {
    return {
      ok: false,
      error:
        auth.status === 401
          ? "Please sign in as an admin to perform this action."
          : "Forbidden: admin role required.",
    };
  }

  return { ok: true, supabase, userId: auth.userId };
}

function extractCategorySlug(
  rel: { slug: string } | Array<{ slug: string }> | null | undefined
): string | null {
  if (!rel) return null;
  const item = Array.isArray(rel) ? rel[0] : rel;
  return item?.slug?.trim() || null;
}

async function lookupImageCategorySlug(
  supabase: SupabaseClient<Database>,
  imageId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("images")
    .select("category:categories!images_category_id_fkey(slug)")
    .eq("id", imageId)
    .maybeSingle();

  return extractCategorySlug(
    (data as unknown as {
      category?: { slug: string } | Array<{ slug: string }> | null;
    } | null)?.category
  );
}

const SLIDES_CACHE_NAME = "api-cache";
const SLIDES_CACHE_ORIGIN = "https://cache.local";
const SLIDES_PURGE_BATCH_SIZE = 20;
const SLIDES_PURGE_PAGE_SIZE = 1000;
const SLIDES_PURGE_MAX_IDS = 5000;

function buildSlidesCacheKey(imageId: string): Request {
  const normalizedId = imageId.trim().toLowerCase();
  return new Request(
    `${SLIDES_CACHE_ORIGIN}/api/images/${encodeURIComponent(normalizedId)}/slides`,
    { method: "GET" }
  );
}

async function purgeSlidesEdgeCache(imageId: string): Promise<void> {
  if (!isValidUuid(imageId)) return;
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(SLIDES_CACHE_NAME);
    await cache.delete(buildSlidesCacheKey(imageId));
  } catch {
    // Ignore Cache API unavailability in local Node/dev or transient edge errors.
  }
}

async function purgeManySlidesEdgeCache(
  imageIds: readonly string[]
): Promise<void> {
  if (imageIds.length === 0) return;
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(SLIDES_CACHE_NAME);
    const uniqueIds = Array.from(
      new Set(
        imageIds
          .filter((id) => isValidUuid(id))
          .map((id) => id.trim().toLowerCase())
      )
    );
    for (let i = 0; i < uniqueIds.length; i += SLIDES_PURGE_BATCH_SIZE) {
      const batch = uniqueIds.slice(i, i + SLIDES_PURGE_BATCH_SIZE);
      await Promise.allSettled(
        batch.map((id) => cache.delete(buildSlidesCacheKey(id)))
      );
    }
  } catch {
    // Ignore Cache API unavailability in local Node/dev or transient edge errors.
  }
}

function revalidateCatalogScopes(options: {
  tags: readonly string[];
  paths?: ReadonlyArray<string | null | undefined>;
  layout?: boolean;
}) {
  after(() => Promise.allSettled([purgePages(), purgePublicApi()]));
  for (const tag of new Set(options.tags)) {
    updateTag(tag);
  }
  if (options.layout) {
    revalidatePath("/", "layout");
  }
  for (const path of new Set(options.paths ?? [])) {
    if (path) {
      revalidatePath(path);
    }
  }
}

function isValidDimension(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_IMAGE_DIMENSION
  );
}

function validateSlidesInput(
  rawSlides: SlideUploadInput[] | undefined
):
  | {
      ok: true;
      slides: Array<{
        cloudinary_public_id: string;
        width: number;
        height: number;
      }>;
    }
  | { ok: false; error: string } {
  if (!Array.isArray(rawSlides) || rawSlides.length < 1) {
    return { ok: false, error: "Please add at least one design photo." };
  }
  if (rawSlides.length > MAX_SLIDES_PER_DESIGN) {
    return {
      ok: false,
      error: `A design can have at most ${MAX_SLIDES_PER_DESIGN} photos.`,
    };
  }

  const seen = new Set<string>();
  const normalized: Array<{
    cloudinary_public_id: string;
    width: number;
    height: number;
  }> = [];

  for (const slide of rawSlides) {
    const publicId =
      typeof slide?.cloudinaryPublicId === "string"
        ? slide.cloudinaryPublicId.trim()
        : "";
    if (!isStudioCloudinaryPublicId(publicId)) {
      return {
        ok: false,
        error: "Invalid Cloudinary public_id (must reside in cement-designs/).",
      };
    }
    if (seen.has(publicId)) {
      return {
        ok: false,
        error: "Duplicate photo detected in slide list.",
      };
    }
    seen.add(publicId);

    const width = Math.round(Number(slide.width));
    const height = Math.round(Number(slide.height));
    if (!isValidDimension(width) || !isValidDimension(height)) {
      return {
        ok: false,
        error: "Image dimensions must be valid positive integers.",
      };
    }

    normalized.push({
      cloudinary_public_id: publicId,
      width,
      height,
    });
  }

  return { ok: true, slides: normalized };
}

async function isAssetReferencedAnywhere(
  supabase: SupabaseClient<Database>,
  publicId: string
): Promise<boolean> {
  const [imagesRes, slidesRes] = await Promise.all([
    supabase
      .from("images")
      .select("id", { count: "exact", head: true })
      .eq("cloudinary_public_id", publicId),
    supabase
      .from("design_images")
      .select("id", { count: "exact", head: true })
      .eq("cloudinary_public_id", publicId),
  ]);

  if (imagesRes.error) {
    return true;
  }
  if ((imagesRes.count ?? 0) > 0) return true;
  if (slidesRes.error) {
    const code = slidesRes.error.code ?? "";
    if (code !== "42P01" && code !== "PGRST205") {
      return true;
    }
  } else if ((slidesRes.count ?? 0) > 0) {
    return true;
  }
  return false;
}

export async function createImageAction(
  input: CreateImageInput
): Promise<AdminActionResult<{ id: string }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const validatedSlides = validateSlidesInput(input.slides);
  if (!validatedSlides.ok) {
    return { ok: false, error: validatedSlides.error };
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length > MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
    };
  }

  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
    };
  }

  if (!isValidUuid(input.categoryId)) {
    return { ok: false, error: "Please choose a valid category." };
  }

  const { data: category, error: catError } = await guard.supabase
    .from("categories")
    .select("id, slug")
    .eq("id", input.categoryId)
    .maybeSingle();

  if (catError || !category) {
    return { ok: false, error: "Selected category was not found." };
  }

  const tags = normalizeTags(typeof input.tags === "string" ? input.tags : "");
  const isFeatured = Boolean(input.isFeatured);

  const { data: createdId, error: rpcError } = await guard.supabase.rpc(
    "create_design_with_slides",
    {
      p_title: title,
      p_description: description,
      p_category_id: input.categoryId,
      p_tags: tags,
      p_is_featured: isFeatured,
      p_slides: validatedSlides.slides,
    }
  );

  if (rpcError || !createdId) {
    if (rpcError?.code === "23505") {
      return { ok: false, error: "One of these image assets is already registered." };
    }
    return {
      ok: false,
      error: rpcError?.message || "Could not save design to database.",
    };
  }

  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.stats,
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: ["/", category.slug ? `/category/${category.slug}` : null, "/sitemap.xml"],
  });
  return { ok: true, id: createdId };
}

export async function updateImageAction(
  input: UpdateImageInput
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(input.id)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length > MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
    };
  }

  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
    };
  }

  if (!isValidUuid(input.categoryId)) {
    return { ok: false, error: "Please select a valid category." };
  }

  const [{ data: existing, error: fetchError }, { data: category, error: catError }] =
    await Promise.all([
      guard.supabase
        .from("images")
        .select("id, category_id, category:categories!images_category_id_fkey(slug)")
        .eq("id", input.id)
        .maybeSingle(),
      guard.supabase
        .from("categories")
        .select("id, slug")
        .eq("id", input.categoryId)
        .maybeSingle(),
    ]);

  if (fetchError || !existing) {
    return { ok: false, error: "Design not found." };
  }

  if (catError || !category) {
    return { ok: false, error: "Selected category was not found." };
  }

  const tags = normalizeTags(typeof input.tags === "string" ? input.tags : "");
  const isFeatured =
    typeof input.isFeatured === "boolean" ? input.isFeatured : undefined;

  const { error: updateError } = await guard.supabase
    .from("images")
    .update({
      title,
      description,
      category_id: input.categoryId,
      tags,
      ...(isFeatured !== undefined ? { is_featured: isFeatured } : {}),
    })
    .eq("id", input.id);

  if (updateError) {
    return {
      ok: false,
      error: updateError.message || "Could not update design.",
    };
  }

  const oldCategorySlug = extractCategorySlug(
    (existing as unknown as {
      category?: { slug: string } | Array<{ slug: string }> | null;
    }).category
  );

  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.designs,
      FEED_CACHE_TAGS.beforeAfter,
    ],
    paths: [
      "/",
      `/design/${input.id}`,
      oldCategorySlug ? `/category/${oldCategorySlug}` : null,
      category.slug ? `/category/${category.slug}` : null,
    ],
  });
  return { ok: true };
}

export async function getDesignSlidesAction(
  imageId: string
): Promise<AdminActionResult<{ slides: AdminDesignSlide[] }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const { data, error } = await guard.supabase
    .from("design_images")
    .select("id, cloudinary_public_id, width, height, sort_order")
    .eq("image_id", imageId)
    .order("sort_order", { ascending: true });

  if (error) {
    return {
      ok: false,
      error: error.message || "Could not load design photos.",
    };
  }

  const slides: AdminDesignSlide[] = (data ?? []).map((row) => ({
    id: row.id,
    cloudinaryPublicId: row.cloudinary_public_id,
    width: row.width,
    height: row.height,
    sortOrder: row.sort_order,
    thumbUrl: safeFeedThumbUrl(row.cloudinary_public_id),
  }));

  return { ok: true, slides };
}

export async function addDesignSlidesAction(
  imageId: string,
  slides: SlideUploadInput[]
): Promise<AdminActionResult<{ slides: AdminDesignSlide[] }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const validated = validateSlidesInput(slides);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const { data, error } = await guard.supabase.rpc("add_design_slides", {
    p_image_id: imageId,
    p_slides: validated.slides,
  });

  if (error) {
    return {
      ok: false,
      error: error.message || "Could not add photos to design.",
    };
  }

  const catSlug = await lookupImageCategorySlug(guard.supabase, imageId);
  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.slides,
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.designs,
    ],
    paths: ["/", `/design/${imageId}`, catSlug ? `/category/${catSlug}` : null],
  });
  await purgeSlidesEdgeCache(imageId);

  const added: AdminDesignSlide[] = (data ?? []).map((row) => ({
    id: row.id,
    cloudinaryPublicId: row.cloudinary_public_id,
    width: row.width,
    height: row.height,
    sortOrder: row.sort_order,
    thumbUrl: safeFeedThumbUrl(row.cloudinary_public_id),
  }));

  return { ok: true, slides: added };
}

export async function reorderDesignSlidesAction(
  imageId: string,
  orderedSlideIds: string[]
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  if (
    !Array.isArray(orderedSlideIds) ||
    orderedSlideIds.length === 0 ||
    orderedSlideIds.length > MAX_SLIDES_PER_DESIGN
  ) {
    return { ok: false, error: "Invalid slide ordering list." };
  }

  const cleanedIds: string[] = [];
  const seen = new Set<string>();
  for (const id of orderedSlideIds) {
    if (!isValidUuid(id)) {
      return { ok: false, error: "Invalid slide ID in ordering list." };
    }
    const lower = id.trim().toLowerCase();
    if (seen.has(lower)) {
      return { ok: false, error: "Duplicate slide ID in ordering list." };
    }
    seen.add(lower);
    cleanedIds.push(id.trim());
  }

  const { error } = await guard.supabase.rpc("reorder_design_slides", {
    p_image_id: imageId,
    p_ordered_slide_ids: cleanedIds,
  });

  if (error) {
    return {
      ok: false,
      error: error.message || "Could not reorder design photos.",
    };
  }

  const catSlug = await lookupImageCategorySlug(guard.supabase, imageId);
  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.slides,
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.designs,
      FEED_CACHE_TAGS.beforeAfter,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: [
      "/",
      `/design/${imageId}`,
      catSlug ? `/category/${catSlug}` : null,
      "/sitemap.xml",
    ],
  });
  await purgeSlidesEdgeCache(imageId);
  return { ok: true };
}

export async function deleteDesignSlideAction(
  slideId: string
): Promise<
  AdminActionResult<{
    deletedPublicId: string;
    newPrimaryPublicId: string;
    newPrimaryWidth: number;
    newPrimaryHeight: number;
    warning?: string;
  }>
> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(slideId)) {
    return { ok: false, error: "Invalid slide ID." };
  }

  const { data: slideMeta } = await guard.supabase
    .from("design_images")
    .select("image_id")
    .eq("id", slideId)
    .maybeSingle();

  const { data, error } = await guard.supabase.rpc("delete_design_slide", {
    p_slide_id: slideId,
  });

  if (error || !data?.[0]) {
    return {
      ok: false,
      error: error?.message || "Could not delete design photo.",
    };
  }

  const outcome = data[0];
  const parentImageId = slideMeta?.image_id ?? null;
  const catSlug = parentImageId
    ? await lookupImageCategorySlug(guard.supabase, parentImageId)
    : null;
  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.slides,
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.designs,
      FEED_CACHE_TAGS.beforeAfter,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: [
      "/",
      parentImageId ? `/design/${parentImageId}` : null,
      catSlug ? `/category/${catSlug}` : null,
      "/sitemap.xml",
    ],
  });
  if (parentImageId) {
    await purgeSlidesEdgeCache(parentImageId);
  }

  let warning: string | undefined;
  if (isStudioCloudinaryPublicId(outcome.deleted_public_id)) {
    try {
      await deleteCloudinaryImage(outcome.deleted_public_id);
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : "Could not delete photo from Cloudinary.";
      console.error("Cloudinary cleanup failed after slide delete:", {
        slideId,
        publicId: outcome.deleted_public_id,
        error: detail,
      });
      warning = `Photo removed from design, but Cloudinary cleanup failed: ${detail}`;
    }
  }

  return {
    ok: true,
    deletedPublicId: outcome.deleted_public_id,
    newPrimaryPublicId: outcome.new_primary_public_id,
    newPrimaryWidth: outcome.new_primary_width,
    newPrimaryHeight: outcome.new_primary_height,
    ...(warning ? { warning } : {}),
  };
}

export async function deleteImageAction(
  imageId: string
): Promise<AdminActionResult<{ warning?: string }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  // 1. Collect all Cloudinary public IDs (primary + all slides) BEFORE DB delete.
  const [{ data: existingSlides }, { data: existingImage }] = await Promise.all([
    guard.supabase
      .from("design_images")
      .select("cloudinary_public_id")
      .eq("image_id", imageId),
    guard.supabase
      .from("images")
      .select("id, cloudinary_public_id, category:categories!images_category_id_fkey(slug)")
      .eq("id", imageId)
      .maybeSingle(),
  ]);

  if (!existingImage) {
    return { ok: false, error: "Design not found." };
  }

  const publicIdsToDelete = new Set<string>();
  if (isStudioCloudinaryPublicId(existingImage.cloudinary_public_id)) {
    publicIdsToDelete.add(existingImage.cloudinary_public_id.trim());
  }
  for (const slide of existingSlides ?? []) {
    if (isStudioCloudinaryPublicId(slide.cloudinary_public_id)) {
      publicIdsToDelete.add(slide.cloudinary_public_id.trim());
    }
  }

  // 2. Delete the DB row first so failed DB writes never leave broken cards.
  //    ON DELETE CASCADE clears design_images, favorites, comments, inquiries;
  //    ON DELETE SET NULL clears before_after.after_image_id and site_settings.hero_image_1/2/3_id.
  const { data: deleted, error: deleteError } = await guard.supabase
    .from("images")
    .delete()
    .eq("id", imageId)
    .select("id")
    .maybeSingle();

  if (deleteError) {
    return {
      ok: false,
      error: deleteError.message || "Could not delete design record.",
    };
  }

  if (!deleted) {
    return { ok: false, error: "Design not found." };
  }

  const deletedCategorySlug = extractCategorySlug(
    (existingImage as unknown as {
      category?: { slug: string } | Array<{ slug: string }> | null;
    }).category
  );

  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.stats,
      FEED_CACHE_TAGS.popular,
      FEED_CACHE_TAGS.hero,
      FEED_CACHE_TAGS.beforeAfter,
      FEED_CACHE_TAGS.catalogItems,
      FEED_CACHE_TAGS.feedPages,
      FEED_CACHE_TAGS.designs,
      FEED_CACHE_TAGS.slides,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: [
      "/",
      `/design/${imageId}`,
      deletedCategorySlug ? `/category/${deletedCategorySlug}` : null,
      "/sitemap.xml",
    ],
  });
  await purgeSlidesEdgeCache(imageId);

  // 3. Clean up every collected Cloudinary asset after DB delete succeeds.
  const failedAssets: string[] = [];
  for (const publicId of publicIdsToDelete) {
    try {
      await deleteCloudinaryImage(publicId);
    } catch (error) {
      const detail =
        error instanceof CloudinaryConfigError || error instanceof Error
          ? error.message
          : "Could not delete image from Cloudinary.";
      console.error("Cloudinary cleanup failed after DB delete:", {
        imageId,
        publicId,
        error: detail,
      });
      failedAssets.push(`${publicId} (${detail})`);
    }
  }

  if (failedAssets.length > 0) {
    return {
      ok: true,
      warning: `Design removed from gallery, but Cloudinary cleanup failed for ${failedAssets.length} asset(s): ${failedAssets.join(", ")}`,
    };
  }

  return { ok: true };
}

export async function saveHeroShowcaseAction(
  input: SaveHeroShowcaseInput
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const normalizeSlot = (value: string | null | undefined): string | null | "invalid" => {
    if (value === null || value === undefined || value === "") return null;
    if (!isValidUuid(value)) return "invalid";
    return value.trim();
  };

  const slot1 = normalizeSlot(input.slot1Id);
  const slot2 = normalizeSlot(input.slot2Id);
  const slot3 = normalizeSlot(input.slot3Id);

  if (slot1 === "invalid" || slot2 === "invalid" || slot3 === "invalid") {
    return { ok: false, error: "Invalid design ID selected for Hero Showcase." };
  }

  const nonNullIds = [slot1, slot2, slot3].filter((id): id is string => id !== null);
  const uniqueIds = new Set(nonNullIds.map((id) => id.toLowerCase()));
  if (uniqueIds.size !== nonNullIds.length) {
    return {
      ok: false,
      error: "Each Hero Showcase slot must use a different design.",
    };
  }

  if (nonNullIds.length > 0) {
    const { data: found, error: lookupError } = await guard.supabase
      .from("images")
      .select("id")
      .in("id", nonNullIds);

    if (lookupError) {
      return { ok: false, error: "Could not verify selected hero designs." };
    }

    if ((found?.length ?? 0) !== nonNullIds.length) {
      return {
        ok: false,
        error: "One or more selected hero designs no longer exist.",
      };
    }
  }

  const { error: upsertError } = await guard.supabase
    .from("site_settings")
    .upsert(
      {
        id: 1,
        hero_image_1_id: slot1,
        hero_image_2_id: slot2,
        hero_image_3_id: slot3,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (upsertError) {
    return {
      ok: false,
      error: upsertError.message || "Could not save Hero Showcase.",
    };
  }

  revalidateCatalogScopes({
    tags: [FEED_CACHE_TAGS.hero],
    paths: ["/"],
  });
  return { ok: true };
}

export async function createCategoryAction(
  input: CreateCategoryInput
): Promise<AdminActionResult<{ id: string }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > MAX_CATEGORY_NAME_LENGTH) {
    return {
      ok: false,
      error: `Category name must be 1–${MAX_CATEGORY_NAME_LENGTH} characters.`,
    };
  }

  const slug =
    typeof input.slug === "string" ? input.slug.trim().toLowerCase() : "";
  if (!isValidCategorySlug(slug)) {
    return {
      ok: false,
      error:
        "Slug must contain only lowercase letters, numbers, and hyphens (e.g. outdoor-features).",
    };
  }

  const { data: maxOrderRow } = await guard.supabase
    .from("categories")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSortOrder = (maxOrderRow?.sort_order ?? 0) + 1;

  const { data: inserted, error: insertError } = await guard.supabase
    .from("categories")
    .insert({
      name,
      slug,
      sort_order: nextSortOrder,
    })
    .select("id, slug")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      return {
        ok: false,
        error: "A category with this slug already exists.",
      };
    }
    return {
      ok: false,
      error: insertError?.message || "Could not create category.",
    };
  }

  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.categories,
      FEED_CACHE_TAGS.stats,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: ["/", `/category/${inserted.slug}`, "/sitemap.xml"],
    layout: true,
  });
  return { ok: true, id: inserted.id };
}

export async function deleteCategoryAction(
  categoryId: string
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(categoryId)) {
    return { ok: false, error: "Invalid category ID." };
  }

  const { count, error: countError } = await guard.supabase
    .from("images")
    .select("id", { count: "exact", head: true })
    .eq("category_id", categoryId);

  if (countError) {
    return { ok: false, error: "Could not verify category usage." };
  }

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: `Cannot delete a category that still has ${count} design${count === 1 ? "" : "s"}. Move or delete those designs first.`,
    };
  }

  const { data: deleted, error: deleteError } = await guard.supabase
    .from("categories")
    .delete()
    .eq("id", categoryId)
    .select("id, slug")
    .maybeSingle();

  if (deleteError) {
    if (deleteError.code === "23503") {
      return {
        ok: false,
        error: "Cannot delete category while designs still reference it.",
      };
    }
    return {
      ok: false,
      error: deleteError.message || "Could not delete category.",
    };
  }

  if (!deleted) {
    return { ok: false, error: "Category not found." };
  }

  revalidateCatalogScopes({
    tags: [
      FEED_CACHE_TAGS.categories,
      FEED_CACHE_TAGS.stats,
      FEED_CACHE_TAGS.sitemap,
    ],
    paths: ["/", `/category/${deleted.slug}`, "/sitemap.xml"],
    layout: true,
  });
  return { ok: true };
}

export async function saveBeforeAfterAction(
  input: SaveBeforeAfterInput
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const beforePublicId =
    typeof input.beforePublicId === "string" ? input.beforePublicId.trim() : "";
  if (!isStudioCloudinaryPublicId(beforePublicId)) {
    return {
      ok: false,
      error: "A valid Before image uploaded under cement-designs/ is required.",
    };
  }

  const beforeWidth = Math.round(Number(input.beforeWidth));
  const beforeHeight = Math.round(Number(input.beforeHeight));
  if (!isValidDimension(beforeWidth) || !isValidDimension(beforeHeight)) {
    return { ok: false, error: "Invalid Before image dimensions." };
  }

  if (!isValidUuid(input.afterImageId)) {
    return { ok: false, error: "Please select an After image from the gallery." };
  }

  const [{ data: afterImg, error: afterErr }, { data: prevBa }] =
    await Promise.all([
      guard.supabase
        .from("images")
        .select("id")
        .eq("id", input.afterImageId)
        .maybeSingle(),
      guard.supabase
        .from("before_after")
        .select("before_public_id")
        .eq("id", 1)
        .maybeSingle(),
    ]);

  if (afterErr || !afterImg) {
    return { ok: false, error: "Selected After gallery image was not found." };
  }

  const { error: upsertError } = await guard.supabase.from("before_after").upsert(
    {
      id: 1,
      before_public_id: beforePublicId,
      before_width: beforeWidth,
      before_height: beforeHeight,
      after_image_id: input.afterImageId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    return {
      ok: false,
      error: upsertError.message || "Could not save Before & After showcase.",
    };
  }

  // Delete replaced standalone Before asset from Cloudinary if neither images nor design_images uses it.
  const previousPublicId = prevBa?.before_public_id?.trim() ?? null;
  if (
    previousPublicId &&
    previousPublicId !== beforePublicId &&
    isStudioCloudinaryPublicId(previousPublicId)
  ) {
    const stillUsed = await isAssetReferencedAnywhere(
      guard.supabase,
      previousPublicId
    );
    if (!stillUsed) {
      await deleteCloudinaryImage(previousPublicId).catch((err) => {
        console.warn("Could not clean up previous Before image:", err);
      });
    }
  }

  revalidateCatalogScopes({
    tags: [FEED_CACHE_TAGS.beforeAfter],
    paths: ["/"],
  });
  return { ok: true };
}

export async function clearBeforeAfterAction(): Promise<
  AdminActionResult<{ warning?: string }>
> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const { data: current } = await guard.supabase
    .from("before_after")
    .select("before_public_id")
    .eq("id", 1)
    .maybeSingle();

  const oldPublicId = current?.before_public_id?.trim() ?? null;

  const { error: updateError } = await guard.supabase
    .from("before_after")
    .upsert(
      {
        id: 1,
        before_public_id: null,
        before_width: null,
        before_height: null,
        after_image_id: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (updateError) {
    return {
      ok: false,
      error: updateError.message || "Could not clear Before & After showcase.",
    };
  }

  revalidateCatalogScopes({
    tags: [FEED_CACHE_TAGS.beforeAfter],
    paths: ["/"],
  });

  if (oldPublicId && isStudioCloudinaryPublicId(oldPublicId)) {
    const stillUsed = await isAssetReferencedAnywhere(
      guard.supabase,
      oldPublicId
    );

    if (!stillUsed) {
      try {
        await deleteCloudinaryImage(oldPublicId);
      } catch (error) {
        const detail =
          error instanceof Error
            ? error.message
            : "Could not delete Before image from Cloudinary.";
        console.error("Cloudinary cleanup failed after clearing Before/After:", {
          publicId: oldPublicId,
          error: detail,
        });
        return {
          ok: true,
          warning: `Before & After cleared, but Cloudinary cleanup failed: ${detail}`,
        };
      }
    }
  }

  return { ok: true };
}

export async function deleteCommentAction(
  commentId: string
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(commentId)) {
    return { ok: false, error: "Invalid comment ID." };
  }

  const { data: deleted, error } = await guard.supabase
    .from("comments")
    .delete()
    .eq("id", commentId)
    .select("id, image_id")
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message || "Could not delete comment." };
  }

  if (!deleted) {
    return { ok: false, error: "Comment not found." };
  }

  revalidatePath(`/design/${deleted.image_id}`);
  after(() => purgePages([`design-${deleted.image_id.toLowerCase()}`]));
  return { ok: true };
}

export async function deleteFeedbackAction(
  feedbackId: string
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(feedbackId)) {
    return { ok: false, error: "Invalid feedback ID." };
  }

  const { data: deleted, error } = await guard.supabase
    .from("feedback")
    .delete()
    .eq("id", feedbackId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message || "Could not delete feedback." };
  }

  if (!deleted) {
    return { ok: false, error: "Feedback entry not found." };
  }

  revalidatePath("/admin");
  return { ok: true };
}

export async function setCommentsEnabledAction(
  enabled: boolean
): Promise<AdminActionResult<{ commentsEnabled: boolean }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const nextEnabled = Boolean(enabled);

  const { error } = await guard.supabase.from("site_settings").upsert(
    {
      id: 1,
      comments_enabled: nextEnabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    return {
      ok: false,
      error: error.message || "Could not update comment settings.",
    };
  }

  revalidateCatalogScopes({
    tags: [FEED_CACHE_TAGS.settings],
    layout: true,
  });

  return { ok: true, commentsEnabled: nextEnabled };
}

export async function refreshPublicCacheAction(): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  revalidateCatalogScopes({
    tags: [CATALOG_CACHE_TAG, ...Object.values(FEED_CACHE_TAGS)],
    paths: ["/", "/sitemap.xml"],
    layout: true,
  });
  revalidatePath("/category/[slug]", "page");
  revalidatePath("/design/[id]", "page");

  if (typeof caches !== "undefined") {
    try {
      const imageIds: string[] = [];
      for (
        let offset = 0;
        offset < SLIDES_PURGE_MAX_IDS;
        offset += SLIDES_PURGE_PAGE_SIZE
      ) {
        const { data, error } = await guard.supabase
          .from("images")
          .select("id")
          .order("id", { ascending: true })
          .range(offset, offset + SLIDES_PURGE_PAGE_SIZE - 1);
        if (error || !data?.length) break;
        for (const row of data) {
          if (row.id) imageIds.push(row.id);
        }
        if (data.length < SLIDES_PURGE_PAGE_SIZE) break;
      }
      await purgeManySlidesEdgeCache(imageIds);
    } catch {
      // Never fail manual refresh if edge cache purge encounters an error.
    }
  }

  return { ok: true };
}
