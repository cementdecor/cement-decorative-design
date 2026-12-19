"use server";

import { revalidatePath, updateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGE_DIMENSION,
  MAX_TITLE_LENGTH,
  isValidCategorySlug,
  isValidUuid,
  normalizeTags,
} from "@/lib/admin-helpers";
import { isStudioCloudinaryPublicId } from "@/lib/cloudinary";
import {
  CloudinaryConfigError,
  deleteCloudinaryImage,
} from "@/lib/cloudinary.server";
import { CATALOG_CACHE_TAG } from "@/lib/feed";
import { verifyAdminAccess } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type AdminActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

export interface CreateImageInput {
  cloudinaryPublicId: string;
  width: number;
  height: number;
  title: string;
  description: string;
  categoryId: string;
  tags: string;
}

export interface UpdateImageInput {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  tags: string;
}

export interface CreateCategoryInput {
  name: string;
  slug: string;
}

export interface SetCategoryCoverInput {
  categoryId: string;
  imageId: string | null;
}

export interface SaveBeforeAfterInput {
  beforePublicId: string;
  beforeWidth: number;
  beforeHeight: number;
  afterImageId: string;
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

function revalidateCatalogPaths(options?: {
  designId?: string;
  categorySlug?: string;
}) {
  updateTag(CATALOG_CACHE_TAG);
  revalidatePath("/", "layout");
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  revalidatePath("/category/[slug]", "page");
  revalidatePath("/design/[id]", "page");
  if (options?.categorySlug) {
    revalidatePath(`/category/${options.categorySlug}`);
  }
  if (options?.designId) {
    revalidatePath(`/design/${options.designId}`);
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

export async function createImageAction(
  input: CreateImageInput
): Promise<AdminActionResult<{ id: string }>> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const publicId =
    typeof input.cloudinaryPublicId === "string"
      ? input.cloudinaryPublicId.trim()
      : "";
  if (!isStudioCloudinaryPublicId(publicId)) {
    return {
      ok: false,
      error: "Invalid Cloudinary public_id (must reside in cement-designs/).",
    };
  }

  const width = Math.round(Number(input.width));
  const height = Math.round(Number(input.height));
  if (!isValidDimension(width) || !isValidDimension(height)) {
    return { ok: false, error: "Image dimensions must be valid positive integers." };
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
    .select("id")
    .eq("id", input.categoryId)
    .maybeSingle();

  if (catError || !category) {
    return { ok: false, error: "Selected category was not found." };
  }

  const tags = normalizeTags(typeof input.tags === "string" ? input.tags : "");

  const { data: inserted, error: insertError } = await guard.supabase
    .from("images")
    .insert({
      cloudinary_public_id: publicId,
      width,
      height,
      title,
      description,
      category_id: input.categoryId,
      tags,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      return { ok: false, error: "This image asset is already registered." };
    }
    return {
      ok: false,
      error: insertError?.message || "Could not save design to database.",
    };
  }

  revalidateCatalogPaths({ designId: inserted.id });
  return { ok: true, id: inserted.id };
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
        .select("id, category_id")
        .eq("id", input.id)
        .maybeSingle(),
      guard.supabase
        .from("categories")
        .select("id")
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

  const { error: updateError } = await guard.supabase
    .from("images")
    .update({
      title,
      description,
      category_id: input.categoryId,
      tags,
    })
    .eq("id", input.id);

  if (updateError) {
    return {
      ok: false,
      error: updateError.message || "Could not update design.",
    };
  }

  // Keep category covers consistent: clear cover reference if moved out of old category.
  if (existing.category_id !== input.categoryId) {
    await guard.supabase
      .from("categories")
      .update({ cover_image_id: null })
      .eq("cover_image_id", input.id)
      .neq("id", input.categoryId);
  }

  revalidateCatalogPaths({ designId: input.id });
  return { ok: true };
}

export async function deleteImageAction(
  imageId: string
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const { data: existing, error: fetchError } = await guard.supabase
    .from("images")
    .select("id, cloudinary_public_id")
    .eq("id", imageId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Design not found." };
  }

  // 1. Delete asset from Cloudinary first so DB state isn't lost if Cloudinary is unreachable.
  if (isStudioCloudinaryPublicId(existing.cloudinary_public_id)) {
    try {
      await deleteCloudinaryImage(existing.cloudinary_public_id);
    } catch (error) {
      if (error instanceof CloudinaryConfigError) {
        return { ok: false, error: error.message };
      }
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Cloudinary cleanup failed: ${error.message}`
            : "Could not delete image from Cloudinary.",
      };
    }
  }

  // 2. Explicitly clear FK references on categories and before_after before deleting the row.
  const [{ error: clearCatError }, { error: clearBaError }] = await Promise.all([
    guard.supabase
      .from("categories")
      .update({ cover_image_id: null })
      .eq("cover_image_id", imageId),
    guard.supabase
      .from("before_after")
      .update({
        after_image_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("after_image_id", imageId),
  ]);

  if (clearCatError || clearBaError) {
    return {
      ok: false,
      error: "Failed to clean up category or Before/After references.",
    };
  }

  // 3. Delete image row (favorites and comments cascade via ON DELETE CASCADE).
  const { error: deleteError } = await guard.supabase
    .from("images")
    .delete()
    .eq("id", imageId);

  if (deleteError) {
    return {
      ok: false,
      error: deleteError.message || "Could not delete design record.",
    };
  }

  revalidateCatalogPaths({ designId: imageId });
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

  revalidateCatalogPaths({ categorySlug: inserted.slug });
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

  revalidateCatalogPaths({ categorySlug: deleted.slug });
  return { ok: true };
}

export async function setCategoryCoverAction(
  input: SetCategoryCoverInput
): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!isValidUuid(input.categoryId)) {
    return { ok: false, error: "Invalid category ID." };
  }

  if (input.imageId !== null) {
    if (!isValidUuid(input.imageId)) {
      return { ok: false, error: "Invalid cover image ID." };
    }

    const { data: img, error: imgError } = await guard.supabase
      .from("images")
      .select("id, category_id")
      .eq("id", input.imageId)
      .maybeSingle();

    if (imgError || !img) {
      return { ok: false, error: "Selected cover image was not found." };
    }

    if (img.category_id !== input.categoryId) {
      return {
        ok: false,
        error: "Category cover must belong to the same category.",
      };
    }
  }

  const { data: updated, error: updateError } = await guard.supabase
    .from("categories")
    .update({ cover_image_id: input.imageId })
    .eq("id", input.categoryId)
    .select("id")
    .maybeSingle();

  if (updateError) {
    return {
      ok: false,
      error: updateError.message || "Could not update category cover.",
    };
  }

  if (!updated) {
    return { ok: false, error: "Category not found." };
  }

  revalidateCatalogPaths();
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

  // Delete replaced standalone Before asset from Cloudinary if no gallery image uses it.
  const previousPublicId = prevBa?.before_public_id?.trim() ?? null;
  if (
    previousPublicId &&
    previousPublicId !== beforePublicId &&
    isStudioCloudinaryPublicId(previousPublicId)
  ) {
    const { count } = await guard.supabase
      .from("images")
      .select("id", { count: "exact", head: true })
      .eq("cloudinary_public_id", previousPublicId);

    if ((count ?? 0) === 0) {
      await deleteCloudinaryImage(previousPublicId).catch((err) => {
        console.warn("Could not clean up previous Before image:", err);
      });
    }
  }

  revalidateCatalogPaths();
  return { ok: true };
}

export async function clearBeforeAfterAction(): Promise<AdminActionResult> {
  const guard = await requireAdminAction();
  if (!guard.ok) return { ok: false, error: guard.error };

  const { data: current } = await guard.supabase
    .from("before_after")
    .select("before_public_id")
    .eq("id", 1)
    .maybeSingle();

  const oldPublicId = current?.before_public_id?.trim() ?? null;

  if (oldPublicId && isStudioCloudinaryPublicId(oldPublicId)) {
    const { count } = await guard.supabase
      .from("images")
      .select("id", { count: "exact", head: true })
      .eq("cloudinary_public_id", oldPublicId);

    if ((count ?? 0) === 0) {
      try {
        await deleteCloudinaryImage(oldPublicId);
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? `Cloudinary cleanup failed: ${error.message}`
              : "Could not delete Before image from Cloudinary.",
        };
      }
    }
  }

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

  revalidateCatalogPaths();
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

  revalidateCatalogPaths({ designId: deleted.image_id });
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

  updateTag(CATALOG_CACHE_TAG);
  revalidatePath("/", "layout");
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/design/[id]", "page");

  return { ok: true, commentsEnabled: nextEnabled };
}
