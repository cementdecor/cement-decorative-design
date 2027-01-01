"use server";

import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_COMMENT_LENGTH,
  MAX_FEEDBACK_LENGTH,
  isValidUuid,
} from "@/lib/admin-helpers";
import { CATALOG_CACHE_TAG, type PublicComment } from "@/lib/feed";
import { purgePages } from "@/lib/purge-pages";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type InteractionActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; unauthenticated?: boolean };

async function requireSignedInUser(): Promise<
  | { ok: true; supabase: SupabaseClient<Database>; userId: string }
  | { ok: false; error: string; unauthenticated?: boolean }
> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { ok: false, error: "Authentication service is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      error: "Please sign in with Google to continue.",
      unauthenticated: true,
    };
  }

  return { ok: true, supabase, userId: user.id };
}

export async function toggleFavoriteAction(
  imageId: string,
  desiredState?: boolean
): Promise<InteractionActionResult<{ favorited: boolean }>> {
  const guard = await requireSignedInUser();
  if (!guard.ok) {
    return {
      ok: false,
      error: guard.error,
      unauthenticated: guard.unauthenticated,
    };
  }

  if (!isValidUuid(imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const cleanId = imageId.trim();

  const { data: existing, error: selectError } = await guard.supabase
    .from("favorites")
    .select("image_id")
    .eq("user_id", guard.userId)
    .eq("image_id", cleanId)
    .maybeSingle();

  if (selectError) {
    return { ok: false, error: "Could not update favorite right now." };
  }

  const shouldFavorite =
    typeof desiredState === "boolean" ? desiredState : !existing;

  if (shouldFavorite) {
    if (!existing) {
      const { error: insertError } = await guard.supabase
        .from("favorites")
        .insert({ user_id: guard.userId, image_id: cleanId });

      if (insertError && insertError.code !== "23505") {
        if (insertError.code === "23503") {
          return { ok: false, error: "Design not found." };
        }
        return { ok: false, error: "Could not save favorite." };
      }
    }
  } else if (existing) {
    const { error: deleteError } = await guard.supabase
      .from("favorites")
      .delete()
      .eq("user_id", guard.userId)
      .eq("image_id", cleanId);

    if (deleteError) {
      return { ok: false, error: "Could not remove favorite." };
    }
  }

  return { ok: true, favorited: shouldFavorite };
}

export async function createCommentAction(input: {
  imageId: string;
  body: string;
}): Promise<InteractionActionResult<{ comment: PublicComment }>> {
  const guard = await requireSignedInUser();
  if (!guard.ok) {
    return {
      ok: false,
      error: guard.error,
      unauthenticated: guard.unauthenticated,
    };
  }

  if (!isValidUuid(input.imageId)) {
    return { ok: false, error: "Invalid design ID." };
  }

  const cleanImageId = input.imageId.trim();
  const body = typeof input.body === "string" ? input.body.trim() : "";

  if (!body) {
    return { ok: false, error: "Please write a comment before posting." };
  }
  if (body.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      error: `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`,
    };
  }

  const { data: settings } = await guard.supabase
    .from("site_settings")
    .select("comments_enabled")
    .eq("id", 1)
    .maybeSingle();

  if (settings && settings.comments_enabled === false) {
    return {
      ok: false,
      error: "Comments are currently turned off.",
    };
  }

  const { data: inserted, error: insertError } = await guard.supabase
    .from("comments")
    .insert({
      image_id: cleanImageId,
      user_id: guard.userId,
      body,
    })
    .select("id, image_id, body, created_at")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23503") {
      return { ok: false, error: "Design not found." };
    }
    if (insertError?.code === "42501") {
      return { ok: false, error: "Comments are currently turned off." };
    }
    return { ok: false, error: "Could not post your comment right now." };
  }

  const { data: profile } = await guard.supabase
    .from("profiles")
    .select("display_name")
    .eq("id", guard.userId)
    .maybeSingle();

  const displayName = getSanitizedDisplayName(profile?.display_name, "Guest");

  revalidatePath(`/design/${cleanImageId}`);
  after(() => purgePages([`design-${cleanImageId.toLowerCase()}`]));
  revalidatePath("/admin");

  return {
    ok: true,
    comment: {
      id: inserted.id,
      imageId: inserted.image_id,
      displayName,
      body: inserted.body,
      createdAt: inserted.created_at,
    },
  };
}

export async function deleteOwnCommentAction(
  commentId: string
): Promise<InteractionActionResult> {
  const guard = await requireSignedInUser();
  if (!guard.ok) {
    return {
      ok: false,
      error: guard.error,
      unauthenticated: guard.unauthenticated,
    };
  }

  if (!isValidUuid(commentId)) {
    return { ok: false, error: "Invalid comment ID." };
  }

  const { data: deleted, error: deleteError } = await guard.supabase
    .from("comments")
    .delete()
    .eq("id", commentId.trim())
    .select("id, image_id")
    .maybeSingle();

  if (deleteError) {
    return { ok: false, error: "Could not delete comment." };
  }

  if (!deleted) {
    return { ok: false, error: "Comment not found or cannot be deleted." };
  }

  revalidatePath(`/design/${deleted.image_id}`);
  after(() => purgePages([`design-${deleted.image_id.toLowerCase()}`]));
  revalidatePath("/admin");

  return { ok: true };
}

export async function submitFeedbackAction(input: {
  message: string;
}): Promise<InteractionActionResult> {
  const guard = await requireSignedInUser();
  if (!guard.ok) {
    return {
      ok: false,
      error: guard.error,
      unauthenticated: guard.unauthenticated,
    };
  }

  const message = typeof input.message === "string" ? input.message.trim() : "";

  if (!message) {
    return { ok: false, error: "Please enter your feedback before sending." };
  }
  if (message.length > MAX_FEEDBACK_LENGTH) {
    return {
      ok: false,
      error: `Feedback must be ${MAX_FEEDBACK_LENGTH} characters or fewer.`,
    };
  }

  // Note: Do NOT chain `.select()` here — normal users have INSERT-only RLS on `feedback`.
  const { error: insertError } = await guard.supabase.from("feedback").insert({
    user_id: guard.userId,
    message,
  });

  if (insertError) {
    return { ok: false, error: "Could not send feedback right now." };
  }

  revalidatePath("/admin");

  return { ok: true };
}

/**
 * Records a WhatsApp inquiry for a signed-in user (1 row per user/design, spam-proof).
 * Silently no-ops when unauthenticated, invalid UUID, or pre-003 migration so it never
 * blocks opening WhatsApp.
 */
export async function recordInquiryAction(
  imageId: string
): Promise<{ ok: true; recorded: boolean } | { ok: false }> {
  if (!isValidUuid(imageId)) {
    return { ok: false };
  }

  try {
    const guard = await requireSignedInUser();
    if (!guard.ok) {
      return { ok: true, recorded: false };
    }

    const cleanId = imageId.trim();
    const { error } = await guard.supabase
      .from("inquiries")
      .upsert(
        { user_id: guard.userId, image_id: cleanId },
        { onConflict: "user_id,image_id", ignoreDuplicates: true }
      );

    if (error) {
      if (error.code !== "42P01" && error.code !== "PGRST205") {
        console.error("Failed to record inquiry:", error.message);
      }
      return { ok: false };
    }

    return { ok: true, recorded: true };
  } catch {
    return { ok: false };
  }
}
