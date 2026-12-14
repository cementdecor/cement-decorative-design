import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  isValidCategorySlug,
  isValidUuid,
  safeFeedThumbUrl,
  safeHdUrl,
  safeOgImageUrl,
} from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import { createPublicClient } from "@/lib/supabase/public";

export const DEFAULT_FEED_LIMIT = 20;
export const MAX_FEED_LIMIT = 40;
export const DEFAULT_SIMILAR_LIMIT = 16;
export const MAX_SIMILAR_LIMIT = 20;
export const DEFAULT_COMMENTS_LIMIT = 100;
export const CATALOG_CACHE_TAG = "catalog";
const CATALOG_REVALIDATE_SECONDS = 60;
const SIMILAR_CATALOG_BATCH_SIZE = 1000;
const MAX_SIMILAR_CATALOG_ROWS = 5000;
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

export interface PublicComment {
  id: string;
  imageId: string;
  displayName: string;
  body: string;
  createdAt: string;
}

export interface BeforeAfterShowcase {
  beforePublicId: string;
  beforeUrl: string;
  beforeWidth: number;
  beforeHeight: number;
  afterImageId: string;
  afterPublicId: string;
  afterUrl: string;
  afterWidth: number;
  afterHeight: number;
  afterTitle: string;
  afterCategoryName: string;
  afterCategorySlug: string;
  updatedAt: string;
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

interface RawImageRow {
  id: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  title: string;
  description: string;
  category_id: string;
  tags: string[] | null;
  created_at: string;
  category: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

const IMAGE_WITH_CATEGORY_SELECT =
  "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, category:categories!images_category_id_fkey(name, slug)";

function mapImageRowToFeedItem(row: RawImageRow): FeedImageItem {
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
    : IMAGE_WITH_CATEGORY_SELECT;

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

  const rows = (data ?? []) as unknown as RawImageRow[];
  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
  const items: FeedImageItem[] = pageRows.map(mapImageRowToFeedItem);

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

const fetchCachedDesignById = unstable_cache(
  async (id: string): Promise<FeedImageItem | null> => {
    const supabase = createPublicClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("images")
      .select(IMAGE_WITH_CATEGORY_SELECT)
      .eq("id", id)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!data) return null;
    return mapImageRowToFeedItem(data as unknown as RawImageRow);
  },
  ["design-by-id"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getDesignById = cache(
  async (id: string): Promise<FeedImageItem | null> => {
    if (!isValidUuid(id) || !createPublicClient()) return null;

    try {
      return await fetchCachedDesignById(id.trim());
    } catch (error) {
      console.error(
        "Failed to fetch design by id:",
        error instanceof Error ? error.message : error
      );
      return null;
    }
  }
);

function normalizeTagSet(
  tags: readonly string[] | null | undefined
): Set<string> {
  const normalized = new Set<string>();
  for (const tag of tags ?? []) {
    const cleaned = tag.trim().toLowerCase();
    if (cleaned) {
      normalized.add(cleaned);
    }
  }
  return normalized;
}

function hasOverlappingNormalizedTag(
  tags: readonly string[] | null | undefined,
  targetTags: ReadonlySet<string>
): boolean {
  if (targetTags.size === 0 || !tags || tags.length === 0) {
    return false;
  }

  for (const tag of tags) {
    const cleaned = tag.trim().toLowerCase();
    if (cleaned && targetTags.has(cleaned)) {
      return true;
    }
  }

  return false;
}

function fisherYatesShuffle<T>(items: T[], maxItems = items.length): T[] {
  const take = Math.min(items.length, Math.max(0, maxItems));
  const loopEnd = Math.min(take, Math.max(0, items.length - 1));

  for (let i = 0; i < loopEnd; i += 1) {
    const swapIdx = i + Math.floor(Math.random() * (items.length - i));
    [items[i], items[swapIdx]] = [items[swapIdx], items[i]];
  }

  return take === items.length ? items : items.slice(0, take);
}

const fetchCachedSimilarCatalog = unstable_cache(
  async (): Promise<RawImageRow[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];

    const rows: RawImageRow[] = [];

    for (
      let offset = 0;
      offset < MAX_SIMILAR_CATALOG_ROWS;
      offset += SIMILAR_CATALOG_BATCH_SIZE
    ) {
      const { data, error } = await supabase
        .from("images")
        .select(IMAGE_WITH_CATEGORY_SELECT)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + SIMILAR_CATALOG_BATCH_SIZE - 1);

      if (error) {
        throw new Error(error.message);
      }

      const batch = (data ?? []) as unknown as RawImageRow[];
      rows.push(...batch);

      if (batch.length < SIMILAR_CATALOG_BATCH_SIZE) {
        break;
      }
    }

    return rows;
  },
  ["design-similar-catalog"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

const getSimilarCatalogInRequest = cache(() => fetchCachedSimilarCatalog());

export async function getSimilarDesigns(
  imageId: string,
  limit = DEFAULT_SIMILAR_LIMIT
): Promise<FeedImageItem[] | null> {
  if (!isValidUuid(imageId)) return null;
  if (!createPublicClient()) return [];

  const normalizedId = imageId.trim().toLowerCase();
  const requested = Number(limit);
  const boundedLimit = Number.isFinite(requested)
    ? Math.min(MAX_SIMILAR_LIMIT, Math.max(1, Math.trunc(requested)))
    : DEFAULT_SIMILAR_LIMIT;

  try {
    const catalogRows = await getSimilarCatalogInRequest();
    const targetRow = catalogRows.find(
      (row) => row.id.toLowerCase() === normalizedId
    );

    let targetCategoryId: string;
    let targetTagSet: Set<string>;

    if (targetRow) {
      targetCategoryId = targetRow.category_id;
      targetTagSet = normalizeTagSet(targetRow.tags);
    } else if (catalogRows.length < MAX_SIMILAR_CATALOG_ROWS) {
      return null;
    } else {
      const fallbackTarget = await getDesignById(normalizedId);
      if (!fallbackTarget) {
        return null;
      }
      targetCategoryId = fallbackTarget.categoryId;
      targetTagSet = normalizeTagSet(fallbackTarget.tags);
    }

    const related: RawImageRow[] = [];
    const remaining: RawImageRow[] = [];

    for (const row of catalogRows) {
      if (row.id.toLowerCase() === normalizedId) {
        continue;
      }

      if (
        row.category_id === targetCategoryId ||
        hasOverlappingNormalizedTag(row.tags, targetTagSet)
      ) {
        related.push(row);
      } else {
        remaining.push(row);
      }
    }

    const pickedRows = fisherYatesShuffle(related, boundedLimit);
    if (pickedRows.length < boundedLimit && remaining.length > 0) {
      const needed = boundedLimit - pickedRows.length;
      pickedRows.push(...fisherYatesShuffle(remaining, needed));
    }

    return pickedRows.map(mapImageRowToFeedItem);
  } catch (error) {
    console.error(
      "Failed to fetch similar designs:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
}

const fetchCachedCommentsEnabled = unstable_cache(
  async (): Promise<boolean> => {
    const supabase = createPublicClient();
    if (!supabase) return true;

    const { data, error } = await supabase
      .from("site_settings")
      .select("comments_enabled")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    return data?.comments_enabled ?? true;
  },
  ["feed-comments-enabled"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getCommentsEnabled = cache(async (): Promise<boolean> => {
  if (!createPublicClient()) return true;

  try {
    return await fetchCachedCommentsEnabled();
  } catch (error) {
    console.error(
      "Failed to fetch comments setting:",
      error instanceof Error ? error.message : error
    );
    return true;
  }
});

export const getPublicComments = cache(
  async (
    imageId: string,
    limit = DEFAULT_COMMENTS_LIMIT
  ): Promise<PublicComment[]> => {
    if (!isValidUuid(imageId)) return [];
    const supabase = createPublicClient();
    if (!supabase) return [];

    if (!(await getCommentsEnabled())) {
      return [];
    }

    const boundedLimit = Math.min(200, Math.max(1, Math.trunc(limit)));

    const { data, error } = await supabase
      .from("public_comments")
      .select("id, image_id, display_name, body, created_at")
      .eq("image_id", imageId.trim())
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(boundedLimit);

    if (error) {
      console.error("Failed to fetch public comments:", error.message);
      return [];
    }

    return (data ?? [])
      .filter(
        (row): row is typeof row & { id: string; image_id: string; body: string; created_at: string } =>
          Boolean(row.id && row.image_id && row.body !== null && row.created_at)
      )
      .map((row) => ({
        id: row.id,
        imageId: row.image_id,
        displayName: getSanitizedDisplayName(row.display_name, "Guest"),
        body: row.body,
        createdAt: row.created_at,
      }));
  }
);

interface RawBeforeAfterRow {
  before_public_id: string | null;
  before_width: number | null;
  before_height: number | null;
  after_image_id: string | null;
  updated_at: string;
  after:
    | {
        id: string;
        cloudinary_public_id: string;
        width: number;
        height: number;
        title: string;
        category:
          | { name: string; slug: string }
          | { name: string; slug: string }[]
          | null;
      }
    | {
        id: string;
        cloudinary_public_id: string;
        width: number;
        height: number;
        title: string;
        category:
          | { name: string; slug: string }
          | { name: string; slug: string }[]
          | null;
      }[]
    | null;
}

const fetchCachedBeforeAfter = unstable_cache(
  async (): Promise<BeforeAfterShowcase | null> => {
    const supabase = createPublicClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("before_after")
      .select(
        "before_public_id, before_width, before_height, after_image_id, updated_at, after:images!before_after_after_image_id_fkey(id, cloudinary_public_id, width, height, title, category:categories!images_category_id_fkey(name, slug))"
      )
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    const row = data as unknown as RawBeforeAfterRow | null;
    const beforePublicId = row?.before_public_id?.trim() ?? "";
    const after = unwrapRelation(row?.after);
    if (!row || !beforePublicId || !row.after_image_id || !after) {
      return null;
    }

    const beforeUrl = safeHdUrl(beforePublicId);
    const afterUrl = safeHdUrl(after.cloudinary_public_id);
    if (!beforeUrl || !afterUrl) {
      return null;
    }

    const afterCategory = unwrapRelation(after.category);
    const afterWidth = Math.max(1, after.width || 1);
    const afterHeight = Math.max(1, after.height || 1);

    return {
      beforePublicId,
      beforeUrl,
      beforeWidth:
        row.before_width && row.before_width > 0 ? row.before_width : afterWidth,
      beforeHeight:
        row.before_height && row.before_height > 0
          ? row.before_height
          : afterHeight,
      afterImageId: after.id,
      afterPublicId: after.cloudinary_public_id,
      afterUrl,
      afterWidth,
      afterHeight,
      afterTitle: after.title,
      afterCategoryName: afterCategory?.name ?? "Design",
      afterCategorySlug: afterCategory?.slug ?? "",
      updatedAt: row.updated_at,
    };
  },
  ["feed-before-after"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getBeforeAfterShowcase = cache(
  async (): Promise<BeforeAfterShowcase | null> => {
    if (!createPublicClient()) return null;

    try {
      return await fetchCachedBeforeAfter();
    } catch (error) {
      console.error(
        "Failed to fetch Before & After showcase:",
        error instanceof Error ? error.message : error
      );
      return null;
    }
  }
);

export interface SitemapDesignEntry {
  id: string;
  ogImageUrl: string | null;
  createdAt: string;
}

const SITEMAP_BATCH_SIZE = 1000;
const MAX_SITEMAP_DESIGNS = 10000;
const SITEMAP_REVALIDATE_SECONDS = 300;

const fetchCachedSitemapDesigns = unstable_cache(
  async (): Promise<SitemapDesignEntry[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];

    const results: SitemapDesignEntry[] = [];

    for (let offset = 0; offset < MAX_SITEMAP_DESIGNS; offset += SITEMAP_BATCH_SIZE) {
      const { data, error } = await supabase
        .from("images")
        .select("id, cloudinary_public_id, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + SITEMAP_BATCH_SIZE - 1);

      if (error) {
        throw new Error(error.message);
      }

      const batch = data ?? [];
      for (const row of batch) {
        results.push({
          id: row.id,
          ogImageUrl: safeOgImageUrl(row.cloudinary_public_id),
          createdAt: row.created_at,
        });
      }

      if (batch.length < SITEMAP_BATCH_SIZE) {
        break;
      }
    }

    return results;
  },
  ["sitemap-designs"],
  { revalidate: SITEMAP_REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] }
);

export const getSitemapDesigns = cache(
  async (): Promise<SitemapDesignEntry[]> => {
    if (!createPublicClient()) return [];

    try {
      return await fetchCachedSitemapDesigns();
    } catch (error) {
      console.error(
        "Failed to fetch sitemap designs:",
        error instanceof Error ? error.message : error
      );
      return [];
    }
  }
);
