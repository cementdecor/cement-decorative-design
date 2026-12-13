import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type AdminAuthResult =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Validates that a post-auth redirect target is a relative path on this origin.
 * Rejects protocol-relative URLs (`//evil.com`), backslashes, and control characters.
 */
export function getSafeNextPath(
  raw: string | null | undefined,
  fallback = "/"
): string {
  if (!raw || typeof raw !== "string") return fallback;

  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\r\n\0\\]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://app.local");
    if (parsed.origin !== "https://app.local" || !parsed.pathname.startsWith("/")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Verifies the active Supabase session against Auth and confirms `profiles.role === 'admin'`.
 */
export async function verifyAdminAccess(
  supabase: SupabaseClient<Database>
): Promise<AdminAuthResult> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || profile?.role !== "admin") {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  return { ok: true, userId: user.id };
}

/**
 * Sanitizes a user display name so emails or blank values never leak into public UI.
 */
export function getSanitizedDisplayName(
  candidate: unknown,
  fallback = "Guest"
): string {
  if (typeof candidate !== "string") return fallback;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.includes("@")) return fallback;
  return trimmed.slice(0, 80);
}
