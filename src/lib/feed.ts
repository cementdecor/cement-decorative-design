import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  isValidCategorySlug,
  isValidUuid,
  safeFeedThumbUrl,
} from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import { createPublicClient } from "@/lib/supabase/public";

export const DEFAULT_FEED_LIMIT = 20;
export const MAX_FEED_LIMIT = 40;
export const CATALOG_CACHE_TAG = "catalog";
const CATALOG_REVALIDATE_SECONDS = 60;
const MAX_SEARCH_QUERY_LENGTH = 120;
const MAX_SEARCH_TOKENS = 5;

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export interface SiteStats {
  totalDesigns: number;
  totalCategories: number;
  totalAppreciations: number;
}

export interface FeedCategory {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  coverImageId: string | null;
  coverPublicId: string | null;
  coverThumbUrl: string | null;
}

export interface FeedImageItem {
  id: string;
  cloudinaryPublicId: string;
  thumbUrl: string | null;
  width: number;
  height: number;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  tags: string[];
  createdAt: string;
}

export interface FeedPage {
  items: FeedImageItem[];
  nextCursor: string | null;
  totalCount?: number;
}

export interface FeedQueryOptions {
  categorySlug?: string;
  categoryId?: string;
  query?: string;
  cursor?: string | null;
  limit?: number;
  includeTotalCount?: boolean;
  /**
   * Reserved for v2 personalized ranking based on `favorites` + `images.tags` GIN index.
   * Unused in v1 so chronological public feed stays fast and cacheable.
   */
  viewerUserId?: string | null;
}

export class FeedCursorError extends Error {
  constructor(message = "Invalid pagination cursor.") {
    super(message);
    this.name = "FeedCursorError";
  }
}

interface DecodedCursor {
  createdAt: string;
  id: string;
}

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toBase64Url(raw: string): string {
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): string {
  const normalized = token.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  return atob(`${normalized}${"=".repeat(padding)}`);
}

export function encodeFeedCursor(createdAt: string, id: string): string {
  return toBase64Url(`${createdAt}|${id}`);
}

export function parseFeedCursor(cursor: string): DecodedCursor {
  if (!cursor || cursor.length > 160) {
    throw new FeedCursorError();
  }

  let decoded: string;
  try {
    decoded = fromBase64Url(cursor);
  } catch {
    throw new FeedCursorError();
  }

  const sepIdx = decoded.indexOf("|");
  if (sepIdx <= 0) {
    throw new FeedCursorError();
  }

  const createdAt = decoded.slice(0, sepIdx);
  const id = decoded.slice(sepIdx + 1);
  if (!ISO_TIMESTAMP_PATTERN.test(createdAt) || !isValidUuid(id)) {
    throw new FeedCursorError();
  }

  return { createdAt, id };
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[%_*]/g, "\\$&");
}

function parseSearchTokens(rawQuery: string | undefined): {
  hasInput: boolean;
  phrase: string;
  tokens: string[];
} {
  const trimmed = (rawQuery ?? "").trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
  if (!trimmed) {
    return { hasInput: false, phrase: "", tokens: [] };
  }

  const cleaned = trimmed
    .replace(/[,()\\"{}\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  if (!cleaned) {
    return { hasInput: true, phrase: "", tokens: [] };
  }

  const uniqueTokens: string[] = [];
  for (const part of cleaned.split(" ")) {
    if (part && !uniqueTokens.includes(part)) {
      uniqueTokens.push(part);
      if (uniqueTokens.length >= MAX_SEARCH_TOKENS) break;
    }
  }

  return { hasInput: true, phrase: cleaned, tokens: uniqueTokens };
}

function fallbackCategories(): FeedCategory[] {
  return SITE_CONFIG.defaultCategories.map((cat, idx) => ({
    id: `default-${cat.slug}`,
    name: cat.name,
    slug: cat.slug,
    sortOrder: idx + 1,
    coverImageId: null,
    coverPublicId: null,
    coverThumbUrl: null,
  }));
}

const fetchCachedSiteStats = unstable_cache(
  async (): Promise<SiteStats> => {
    const supabase = createPublicClient();
    if (!supabase) {
      throw new Error("Supabase public client is not configured.");
    }

    const { data, error } = await supabase.rpc("get_site_stats");
    if (error || !data?.[0]) {
      throw new Error(error?.message || "Missing site stats row.");
    }

    return {
      totalDesigns: Number(data[0].total_designs ?? 0),
      totalCategories: Number(data[0].total_categories ?? 0),
      totalAppreciations: Number(data[0].total_appreciations ?? 0),
    };
  },
  ["feed-site-stats"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getSiteStats = cache(async (): Promise<SiteStats> => {
  const fallback: SiteStats = {
    totalDesigns: 0,
    totalCategories: SITE_CONFIG.defaultCategories.length,
    totalAppreciations: 0,
  };

  if (!createPublicClient()) return fallback;

  try {
    return await fetchCachedSiteStats();
  } catch (error) {
    console.error(
      "Failed to fetch site stats:",
      error instanceof Error ? error.message : error
    );
    return fallback;
  }
});

const fetchCachedCategories = unstable_cache(
  async (): Promise<FeedCategory[]> => {
    const supabase = createPublicClient();
    if (!supabase) {
      throw new Error("Supabase public client is not configured.");
    }

    const { data, error } = await supabase
      .from("categories")
      .select(
        "id, name, slug, sort_order, cover_image_id, cover:images!categories_cover_image_id_fkey(id, cloudinary_public_id)"
      )
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => {
      const cover = unwrapRelation(row.cover);
      const coverPublicId = cover?.cloudinary_public_id ?? null;
      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        sortOrder: row.sort_order,
        coverImageId: row.cover_image_id,
        coverPublicId,
        coverThumbUrl: safeFeedThumbUrl(coverPublicId),
      };
    });
  },
  ["feed-categories"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getCategories = cache(async (): Promise<FeedCategory[]> => {
  if (!createPublicClient()) return fallbackCategories();

  try {
    return await fetchCachedCategories();
  } catch (error) {
    console.error(
      "Failed to fetch categories:",
      error instanceof Error ? error.message : error
    );
    return fallbackCategories();
  }
});

export async function getCategoryImageCount(categoryId: string): Promise<number> {
  if (!isValidUuid(categoryId)) return 0;
  const supabase = createPublicClient();
  if (!supabase) return 0;

  const { count, error } = await supabase
    .from("images")
    .select("id", { count: "exact", head: true })
    .eq("category_id", categoryId);

  if (error) {
    console.error("Failed to count category images:", error.message);
    return 0;
  }

  return count ?? 0;
}

async function queryFeedPageUncached(params: {
  categoryId: string | null;
  categorySlug: string | null;
  search: { hasInput: boolean; phrase: string; tokens: string[] };
  parsedCursor: DecodedCursor | null;
  limit: number;
  includeTotalCount: boolean;
}): Promise<FeedPage> {
  const supabase = createPublicClient();
  if (!supabase) {
    return {
      items: [],
      nextCursor: null,
      ...(params.includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  const useSlugJoin = !params.categoryId && Boolean(params.categorySlug);
  const selectClause = useSlugJoin
    ? "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, category:categories!images_category_id_fkey!inner(name, slug)"
    : "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, category:categories!images_category_id_fkey(name, slug)";

  let query = supabase
    .from("images")
    .select(
      selectClause,
      params.includeTotalCount ? { count: "exact" } : undefined
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(params.limit + 1);

  if (params.categoryId) {
    query = query.eq("category_id", params.categoryId);
  } else if (params.categorySlug) {
    query = query.eq("category.slug", params.categorySlug);
  }

  if (params.search.tokens.length > 0) {
    for (const token of params.search.tokens) {
      const escaped = escapeIlikePattern(token);
      const tagCandidates = Array.from(
        new Set([params.search.phrase, token])
      )
        .filter(Boolean)
        .map((t) => `"${t}"`)
        .join(",");

      query = query.or(
        `title.ilike.%${escaped}%,description.ilike.%${escaped}%,tags.ov.{${tagCandidates}}`
      );
    }
  }

  if (params.parsedCursor) {
    query = query.or(
      `created_at.lt."${params.parsedCursor.createdAt}",and(created_at.eq."${params.parsedCursor.createdAt}",id.lt.${params.parsedCursor.id})`
    );
  }

  const { data, count, error } = await query;
  if (error) {
    console.error("Failed to fetch feed page:", error.message);
    throw new Error("Could not load designs.");
  }

  const rows = data ?? [];
  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;

  const items: FeedImageItem[] = pageRows.map((row) => {
    const category = unwrapRelation(row.category);
    return {
      id: row.id,
      cloudinaryPublicId: row.cloudinary_public_id,
      thumbUrl: safeFeedThumbUrl(row.cloudinary_public_id),
      width: row.width,
      height: row.height,
      title: row.title,
      description: row.description,
      categoryId: row.category_id,
      categoryName: category?.name ?? "Design",
      categorySlug: category?.slug ?? "",
      tags: row.tags ?? [],
      createdAt: row.created_at,
    };
  });

  const last = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && last ? encodeFeedCursor(last.created_at, last.id) : null;

  return {
    items,
    nextCursor,
    ...(params.includeTotalCount ? { totalCount: count ?? 0 } : {}),
  };
}

const fetchCachedFeedPage = unstable_cache(
  async (
    categoryId: string,
    categorySlug: string,
    cursorKey: string,
    limit: number,
    includeTotalCount: boolean
  ): Promise<FeedPage> => {
    const parsedCursor = cursorKey ? parseFeedCursor(cursorKey) : null;
    return queryFeedPageUncached({
      categoryId: categoryId || null,
      categorySlug: categorySlug || null,
      search: { hasInput: false, phrase: "", tokens: [] },
      parsedCursor,
      limit,
      includeTotalCount,
    });
  },
  ["feed-page"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

const getFeedPageCachedInRequest = cache(
  (
    categoryId: string,
    categorySlug: string,
    cursorKey: string,
    limit: number,
    includeTotalCount: boolean
  ) =>
    fetchCachedFeedPage(
      categoryId,
      categorySlug,
      cursorKey,
      limit,
      includeTotalCount
    )
);

export async function getFeedPage(
  options: FeedQueryOptions = {}
): Promise<FeedPage> {
  const requestedLimit = Number(options.limit ?? DEFAULT_FEED_LIMIT);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(MAX_FEED_LIMIT, Math.max(1, Math.trunc(requestedLimit)))
    : DEFAULT_FEED_LIMIT;

  const cursorKey = options.cursor?.trim() || "";
  const parsedCursor = cursorKey ? parseFeedCursor(cursorKey) : null;
  const search = parseSearchTokens(options.query);
  const includeTotalCount = Boolean(options.includeTotalCount);

  if (search.hasInput && search.tokens.length === 0) {
    return {
      items: [],
      nextCursor: null,
      ...(includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  const resolvedCategoryId =
    options.categoryId && isValidUuid(options.categoryId)
      ? options.categoryId
      : null;

  let resolvedCategorySlug: string | null = null;
  if (!resolvedCategoryId && options.categorySlug) {
    const slug = options.categorySlug.trim().toLowerCase();
    if (!isValidCategorySlug(slug)) {
      return {
        items: [],
        nextCursor: null,
        ...(includeTotalCount ? { totalCount: 0 } : {}),
      };
    }
    resolvedCategorySlug = slug;
  }

  if (!createPublicClient()) {
    return {
      items: [],
      nextCursor: null,
      ...(includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  if (search.hasInput) {
    return queryFeedPageUncached({
      categoryId: resolvedCategoryId,
      categorySlug: resolvedCategorySlug,
      search,
      parsedCursor,
      limit,
      includeTotalCount,
    });
  }

  return getFeedPageCachedInRequest(
    resolvedCategoryId ?? "",
    resolvedCategorySlug ?? "",
    cursorKey,
    limit,
    includeTotalCount
  );
}
