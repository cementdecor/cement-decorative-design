import { redirect } from "next/navigation";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import type { AdminDashboardData } from "@/components/admin/types";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import { getAdminPageContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function extractSlideCount(value: unknown): number {
  if (Array.isArray(value) && value.length > 0) {
    const raw = Number((value[0] as { count?: number | null })?.count ?? 0);
    if (Number.isFinite(raw) && raw > 0) {
      return Math.min(10, Math.trunc(raw));
    }
  }
  return 1;
}

export default async function AdminPage() {
  const auth = await getAdminPageContext();
  if (!auth.ok) {
    if (auth.status === 401) {
      redirect("/login?next=/admin");
    }
    redirect("/login?error=forbidden");
  }

  const { supabase } = auth;

  const [
    { data: statsRows },
    { data: categoriesRows },
    { data: imagesRowsData, error: imagesError },
    { data: beforeAfterRow },
    { data: siteSettingsRow, error: siteSettingsError },
    { data: commentsRows, count: commentsCount },
    { data: feedbackRows, count: feedbackCount },
  ] = await Promise.all([
    supabase.rpc("get_site_stats"),
    supabase
      .from("categories")
      .select("id, name, slug, sort_order, cover_image_id, created_at")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("images")
      .select(
        "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, is_featured, design_images(count)"
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1000),
    supabase
      .from("before_after")
      .select(
        "before_public_id, before_width, before_height, after_image_id, updated_at"
      )
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("site_settings")
      .select(
        "comments_enabled, hero_image_1_id, hero_image_2_id, hero_image_3_id, updated_at"
      )
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("comments")
      .select(
        "id, image_id, body, created_at, profiles(display_name), images(id, title, cloudinary_public_id)",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("feedback")
      .select("id, message, created_at, profiles(display_name)", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (imagesError) {
    throw new Error(`Failed to load images: ${imagesError.message}`);
  }
  if (siteSettingsError) {
    throw new Error(`Failed to load site settings: ${siteSettingsError.message}`);
  }
  const imagesRows = imagesRowsData ?? [];

  const categories = (categoriesRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    sortOrder: c.sort_order,
    coverImageId: c.cover_image_id,
    createdAt: c.created_at,
  }));

  const images = imagesRows.map((img) => ({
    id: img.id,
    cloudinaryPublicId: img.cloudinary_public_id,
    width: img.width,
    height: img.height,
    title: img.title,
    description: img.description,
    categoryId: img.category_id,
    tags: img.tags ?? [],
    createdAt: img.created_at,
    isFeatured: Boolean(img.is_featured),
    slideCount: extractSlideCount(img.design_images),
  }));

  const comments = (commentsRows ?? []).map((row) => {
    const profile = unwrapRelation(row.profiles);
    const image = unwrapRelation(row.images);
    return {
      id: row.id,
      imageId: row.image_id,
      body: row.body,
      createdAt: row.created_at,
      authorName: getSanitizedDisplayName(profile?.display_name, "Guest"),
      imageTitle: image?.title ?? "",
      imagePublicId: image?.cloudinary_public_id ?? null,
    };
  });

  const feedback = (feedbackRows ?? []).map((row) => {
    const profile = unwrapRelation(row.profiles);
    return {
      id: row.id,
      message: row.message,
      createdAt: row.created_at,
      authorName: getSanitizedDisplayName(profile?.display_name, "Guest"),
    };
  });

  const siteStats = statsRows?.[0];

  const data: AdminDashboardData = {
    stats: {
      totalDesigns: Number(siteStats?.total_designs ?? images.length),
      totalCategories: Number(siteStats?.total_categories ?? categories.length),
      totalAppreciations: Number(siteStats?.total_appreciations ?? 0),
      totalComments: commentsCount ?? comments.length,
      totalFeedback: feedbackCount ?? feedback.length,
    },
    categories,
    images,
    beforeAfter: {
      beforePublicId: beforeAfterRow?.before_public_id ?? null,
      beforeWidth: beforeAfterRow?.before_width ?? null,
      beforeHeight: beforeAfterRow?.before_height ?? null,
      afterImageId: beforeAfterRow?.after_image_id ?? null,
      updatedAt: beforeAfterRow?.updated_at ?? null,
    },
    heroShowcase: {
      slot1Id: siteSettingsRow?.hero_image_1_id ?? null,
      slot2Id: siteSettingsRow?.hero_image_2_id ?? null,
      slot3Id: siteSettingsRow?.hero_image_3_id ?? null,
      updatedAt: siteSettingsRow?.updated_at ?? null,
    },
    comments,
    feedback,
    commentsEnabled: siteSettingsRow?.comments_enabled ?? true,
    cloudinaryConfigured: isCloudinaryConfigured(),
  };

  return <AdminDashboardClient data={data} />;
}
