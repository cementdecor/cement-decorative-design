import type { SupabaseClient } from "@supabase/supabase-js";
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
import {
  buildPostgrestTokenOrClause,
  decodeSearchOffsetCursor,
  encodeSearchOffsetCursor,
  findMatchingCategoryIds,
  parseSearchQuery,
  sortSearchResults,
} from "@/lib/search";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import type { Database } from "@/lib/supabase/database.types";
import { createPublicClient } from "@/lib/supabase/public";

export const DEFAULT_FEED_LIMIT = 20;
export const MAX_FEED_LIMIT = 40;
export const DEFAULT_SIMILAR_LIMIT = 16;
export const MAX_SIMILAR_LIMIT = 20;
export const DEFAULT_COMMENTS_LIMIT = 100;
export const POPULAR_TOP_LIMIT = 10;
export const MAX_HOME_EXCLUDE_IDS = 2000;
export const MAX_SIMILAR_EXCLUDE_IDS = 500;
export const SEARCH_FETCH_LIMIT = 100;
export const CATALOG_CACHE_TAG = "catalog";

export const FEED_CACHE_TAGS = {
  stats: "catalog-stats",
  categories: "catalog-categories",
  popular: "catalog-popular",
  catalogItems: "catalog-items",
  hero: "catalog-hero",
  feedPages: "catalog-feed",
  slides: "catalog-slides",
  designs: "catalog-designs",
  settings: "catalog-settings",
  beforeAfter: "catalog-before-after",
  sitemap: "catalog-sitemap",
} as const;
const CATALOG_REVALIDATE_SECONDS = 86400;
const SIMILAR_CATALOG_BATCH_SIZE = 1000;
const MAX_SIMILAR_CATALOG_ROWS = 5000;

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
}

export interface DesignSlide {
  id: string;
  cloudinaryPublicId: string;
  thumbUrl: string;
  hdUrl: string;
  width: number;
  height: number;
  sortOrder: number;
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
  isFeatured: boolean;
  slideCount: number;
}

export interface DesignDetailItem extends FeedImageItem {
  slides: DesignSlide[];
}

export interface FeedPage {
  items: FeedImageItem[];
  nextCursor: string | null;
  hasMore?: boolean;
  totalCount?: number;
}

export interface SimpleFeedBatch {
  items: FeedImageItem[];
  hasMore: boolean;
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
  offset?: number;
  limit?: number;
  includeTotalCount?: boolean;
}

export class FeedCursorError extends Error {
  constructor(message = "Invalid pagination cursor.") {
    super(message);
    this.name = "FeedCursorError";
  }
}

interface DecodedCursor {
  /** `null` when decoding a legacy 2-part `createdAt|id` cursor. */
  isFeatured: boolean | null;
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

export function encodeFeedCursor(
  createdAt: string,
  id: string,
  isFeatured?: boolean
): string {
  if (typeof isFeatured === "boolean") {
    return toBase64Url(`${isFeatured ? "1" : "0"}|${createdAt}|${id}`);
  }
  return toBase64Url(`${createdAt}|${id}`);
}

export function parseFeedCursor(cursor: string): DecodedCursor {
  if (!cursor || cursor.length > 180) {
    throw new FeedCursorError();
  }

  let decoded: string;
  try {
    decoded = fromBase64Url(cursor);
  } catch {
    throw new FeedCursorError();
  }

  const parts = decoded.split("|");
  if (parts.length === 3) {
    const [flag, createdAt, id] = parts;
    if (
      (flag !== "0" && flag !== "1") ||
      !ISO_TIMESTAMP_PATTERN.test(createdAt) ||
      !Number.isFinite(Date.parse(createdAt)) ||
      !isValidUuid(id)
    ) {
      throw new FeedCursorError();
    }
    return { isFeatured: flag === "1", createdAt, id };
  }

  if (parts.length === 2) {
    const [createdAt, id] = parts;
    if (
      !ISO_TIMESTAMP_PATTERN.test(createdAt) ||
      !Number.isFinite(Date.parse(createdAt)) ||
      !isValidUuid(id)
    ) {
      throw new FeedCursorError();
    }
    return { isFeatured: null, createdAt, id };
  }

  throw new FeedCursorError();
}

function fallbackCategories(): FeedCategory[] {
  return SITE_CONFIG.defaultCategories.map((cat, idx) => ({
    id: `default-${cat.slug}`,
    name: cat.name,
    slug: cat.slug,
    sortOrder: idx + 1,
  }));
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
  is_featured?: boolean | null;
  design_images?: Array<{ count?: number | null }> | null;
  category: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

const IMAGE_WITH_CATEGORY_V2_SELECT =
  "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, is_featured, design_images(count), category:categories!images_category_id_fkey(name, slug)";


const IMAGE_WITH_INNER_CATEGORY_V2_SELECT =
  "id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, is_featured, design_images(count), category:categories!images_category_id_fkey!inner(name, slug)";


function extractSlideCount(row: RawImageRow): number {
  const agg = row.design_images;
  if (Array.isArray(agg) && agg.length > 0) {
    const rawCount = Number(agg[0]?.count ?? 0);
    if (Number.isFinite(rawCount) && rawCount > 0) {
      return Math.min(10, Math.trunc(rawCount));
    }
  }
  return 1;
}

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
    isFeatured: Boolean(row.is_featured),
    slideCount: extractSlideCount(row),
  };
}

function buildFallbackSlide(item: {
  id: string;
  cloudinaryPublicId: string;
  width: number;
  height: number;
}): DesignSlide | null {
  const thumbUrl = safeFeedThumbUrl(item.cloudinaryPublicId);
  const hdUrl = safeHdUrl(item.cloudinaryPublicId);
  if (!thumbUrl || !hdUrl) return null;
  return {
    id: `primary-${item.id}`,
    cloudinaryPublicId: item.cloudinaryPublicId,
    thumbUrl,
    hdUrl,
    width: item.width,
    height: item.height,
    sortOrder: 0,
  };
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
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.stats] }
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
      .select("id, name, slug, sort_order")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      sortOrder: row.sort_order,
    }));
  },
  ["feed-categories"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.categories] }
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

const fetchCachedPopularImageIds = unstable_cache(
  async (): Promise<string[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];

    const { data, error } = await supabase.rpc("get_popular_image_ids", {
      p_limit: POPULAR_TOP_LIMIT,
    });

    if (error) {
      throw new Error(error.message);
    }

    return (data ?? [])
      .map((row) => row.image_id)
      .filter((id): id is string => isValidUuid(id));
  },
  ["feed-popular-image-ids-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.popular] }
);

export const getPopularImageIds = cache(async (): Promise<string[]> => {
  if (!createPublicClient()) return [];

  try {
    return await fetchCachedPopularImageIds();
  } catch (error) {
    console.error(
      "Failed to fetch popular image IDs:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
});

const fetchCachedCatalogItems = unstable_cache(
  async (): Promise<FeedImageItem[]> => {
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
        .select(IMAGE_WITH_CATEGORY_V2_SELECT)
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

    return rows.map(mapImageRowToFeedItem);
  },
  ["feed-catalog-items-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.catalogItems] }
);

const getCatalogItemsInRequest = cache(async (): Promise<FeedImageItem[]> => {
  if (!createPublicClient()) return [];
  try {
    return await fetchCachedCatalogItems();
  } catch (error) {
    console.error(
      "Failed to fetch catalog items:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
});

/**
 * Guest Home Feed ordering (single deduplicated array), built from already-cached
 * popular IDs and catalog items without nesting a second `unstable_cache` layer:
 * 1. Top 10 popular (favorites + inquiries, refreshed daily)
 * 2. Featured designs (newest first)
 * 3. Everything else (newest first)
 */
export const getHomeFeedOrderedIds = cache(async (): Promise<string[]> => {
  if (!createPublicClient()) return [];
  try {
    const [popularIds, catalog] = await Promise.all([
      getPopularImageIds(),
      getCatalogItemsInRequest(),
    ]);

    const liveIds = new Set(catalog.map((item) => item.id));
    const ordered: string[] = [];
    const placed = new Set<string>();

    for (const id of popularIds) {
      if (liveIds.has(id) && !placed.has(id)) {
        placed.add(id);
        ordered.push(id);
      }
    }

    for (const item of catalog) {
      if (item.isFeatured && !placed.has(item.id)) {
        placed.add(item.id);
        ordered.push(item.id);
      }
    }

    for (const item of catalog) {
      if (!placed.has(item.id)) {
        placed.add(item.id);
        ordered.push(item.id);
      }
    }

    return ordered;
  } catch (error) {
    console.error(
      "Failed to compute Home Feed ordering:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
});

function sanitizeExcludeSet(
  excludeIds: readonly string[] | undefined,
  maxItems: number
): Set<string> {
  const set = new Set<string>();
  if (!excludeIds || excludeIds.length === 0) return set;

  for (const raw of excludeIds) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().toLowerCase();
    if (!isValidUuid(trimmed)) continue;
    set.add(trimmed);
    if (set.size >= maxItems) break;
  }

  return set;
}

function sliceByOrderedIds(
  orderedIds: readonly string[],
  catalogById: ReadonlyMap<string, FeedImageItem>,
  excludeSet: ReadonlySet<string>,
  limit: number
): SimpleFeedBatch {
  const items: FeedImageItem[] = [];
  let hasMore = false;

  for (const id of orderedIds) {
    if (excludeSet.has(id.toLowerCase())) continue;
    const item = catalogById.get(id);
    if (!item) continue;

    if (items.length < limit) {
      items.push(item);
    } else {
      hasMore = true;
      break;
    }
  }

  return { items, hasMore };
}

export async function getHomeFeedPage(
  options: { excludeIds?: readonly string[]; limit?: number } = {}
): Promise<SimpleFeedBatch> {
  const requestedLimit = Number(options.limit ?? DEFAULT_FEED_LIMIT);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(MAX_FEED_LIMIT, Math.max(1, Math.trunc(requestedLimit)))
    : DEFAULT_FEED_LIMIT;

  if (!createPublicClient()) {
    return { items: [], hasMore: false };
  }

  const [orderedIds, catalog] = await Promise.all([
    getHomeFeedOrderedIds(),
    getCatalogItemsInRequest(),
  ]);

  const catalogById = new Map<string, FeedImageItem>();
  for (const item of catalog) {
    catalogById.set(item.id, item);
  }

  const excludeSet = sanitizeExcludeSet(options.excludeIds, MAX_HOME_EXCLUDE_IDS);
  return sliceByOrderedIds(orderedIds, catalogById, excludeSet, limit);
}

/**
 * Signed-in Home Feed:
 * 1. Tier 1: matches BOTH a preferred category AND at least one preferred tag (Fisher-Yates shuffled)
 * 2. Tier 2: matches EITHER a preferred category OR at least one preferred tag (Fisher-Yates shuffled)
 * 3. Tier 3: remaining designs in cached guest order (popular -> featured -> newest)
 * Filters out already-shown `excludeIds` so multi-batch scrolling stays duplicate-free.
 */
export async function getPersonalizedHomeFeedPage(
  userId: string,
  supabase: SupabaseClient<Database>,
  options: { excludeIds?: readonly string[]; limit?: number } = {}
): Promise<SimpleFeedBatch> {
  const requestedLimit = Number(options.limit ?? DEFAULT_FEED_LIMIT);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(MAX_FEED_LIMIT, Math.max(1, Math.trunc(requestedLimit)))
    : DEFAULT_FEED_LIMIT;

  if (!isValidUuid(userId)) {
    return getHomeFeedPage({ excludeIds: options.excludeIds, limit });
  }

  const [favRes, inqRes] = await Promise.all([
    supabase
      .from("favorites")
      .select("image_id, image:images(category_id, tags)")
      .eq("user_id", userId)
      .limit(500),
    supabase
      .from("inquiries")
      .select("image_id, image:images(category_id, tags)")
      .eq("user_id", userId)
      .limit(500),
  ]);

  type SignalRow = {
    image_id: string;
    image:
      | { category_id: string; tags: string[] | null }
      | Array<{ category_id: string; tags: string[] | null }>
      | null;
  };

  const signalRows: SignalRow[] = [];
  if (!favRes.error && Array.isArray(favRes.data)) {
    signalRows.push(...(favRes.data as unknown as SignalRow[]));
  }
  if (!inqRes.error && Array.isArray(inqRes.data)) {
    signalRows.push(...(inqRes.data as unknown as SignalRow[]));
  } else if (inqRes.error) {
    console.error("Failed to fetch user inquiries for feed:", inqRes.error.message);
  }

  if (signalRows.length === 0) {
    return getHomeFeedPage({ excludeIds: options.excludeIds, limit });
  }

  const preferredCategories = new Set<string>();
  const preferredTags = new Set<string>();

  for (const row of signalRows) {
    const img = unwrapRelation(row.image);
    if (!img) continue;
    if (img.category_id) {
      preferredCategories.add(img.category_id);
    }
    for (const tag of img.tags ?? []) {
      const cleaned = tag.trim().toLowerCase();
      if (cleaned) preferredTags.add(cleaned);
    }
  }

  if (preferredCategories.size === 0 && preferredTags.size === 0) {
    return getHomeFeedPage({ excludeIds: options.excludeIds, limit });
  }

  const [guestOrderedIds, catalog] = await Promise.all([
    getHomeFeedOrderedIds(),
    getCatalogItemsInRequest(),
  ]);

  const catalogById = new Map<string, FeedImageItem>();
  for (const item of catalog) {
    catalogById.set(item.id, item);
  }

  const tier1Ids: string[] = [];
  const tier2Ids: string[] = [];
  const placed = new Set<string>();

  for (const item of catalog) {
    if (placed.has(item.id)) continue;
    const sameCategory = preferredCategories.has(item.categoryId);
    const sharedTag =
      preferredTags.size > 0 && hasOverlappingNormalizedTag(item.tags, preferredTags);

    if (sameCategory && sharedTag) {
      placed.add(item.id);
      tier1Ids.push(item.id);
    } else if (sameCategory || sharedTag) {
      placed.add(item.id);
      tier2Ids.push(item.id);
    }
  }

  const tier3Ids: string[] = [];
  for (const id of guestOrderedIds) {
    if (!placed.has(id)) {
      placed.add(id);
      tier3Ids.push(id);
    }
  }

  const ordered = [
    ...fisherYatesShuffle(tier1Ids),
    ...fisherYatesShuffle(tier2Ids),
    ...tier3Ids,
  ];

  const excludeSet = sanitizeExcludeSet(options.excludeIds, MAX_HOME_EXCLUDE_IDS);
  return sliceByOrderedIds(ordered, catalogById, excludeSet, limit);
}

const fetchCachedHeroSlotIds = unstable_cache(
  async (): Promise<Array<string | null>> => {
    const supabase = createPublicClient();
    if (!supabase) return [null, null, null];

    const { data, error } = await supabase
      .from("site_settings")
      .select("hero_image_1_id, hero_image_2_id, hero_image_3_id")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    return [
      data?.hero_image_1_id ?? null,
      data?.hero_image_2_id ?? null,
      data?.hero_image_3_id ?? null,
    ];
  },
  ["feed-hero-slot-ids-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.hero] }
);

/**
 * 3-slot Hero Showcase:
 * Uses pinned `site_settings.hero_image_1/2/3_id` and auto-fills any unset slot
 * from the guest Home Feed order (top popular -> featured -> newest), deduplicated.
 */
export const getHeroShowcase = cache(async (): Promise<FeedImageItem[]> => {
  if (!createPublicClient()) return [];

  try {
    const [slotIds, orderedIds, catalog] = await Promise.all([
      fetchCachedHeroSlotIds().catch(() => [null, null, null] as Array<string | null>),
      getHomeFeedOrderedIds(),
      getCatalogItemsInRequest(),
    ]);

    const catalogById = new Map<string, FeedImageItem>();
    for (const item of catalog) {
      if (item.thumbUrl !== null) {
        catalogById.set(item.id, item);
      }
    }

    const used = new Set<string>();
    const resolved: Array<FeedImageItem | null> = [null, null, null];

    for (let i = 0; i < 3; i += 1) {
      const slotId = slotIds[i];
      if (slotId && !used.has(slotId)) {
        const match = catalogById.get(slotId);
        if (match) {
          resolved[i] = match;
          used.add(match.id);
        }
      }
    }

    for (let i = 0; i < 3; i += 1) {
      if (resolved[i] !== null) continue;
      for (const candidateId of orderedIds) {
        if (used.has(candidateId)) continue;
        const match = catalogById.get(candidateId);
        if (match) {
          resolved[i] = match;
          used.add(match.id);
          break;
        }
      }
    }

    return resolved.filter((item): item is FeedImageItem => item !== null);
  } catch (error) {
    console.error(
      "Failed to fetch Hero Showcase:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
});

async function queryFeedPageUncached(params: {
  categoryId: string | null;
  categorySlug: string | null;
  search: { hasInput: boolean; phrase: string; tokens: string[] };
  parsedCursor: DecodedCursor | null;
  offset: number;
  limit: number;
  includeTotalCount: boolean;
}): Promise<FeedPage> {
  const supabase = createPublicClient();
  if (!supabase) {
    return {
      items: [],
      nextCursor: null,
      hasMore: false,
      ...(params.includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  const useSlugJoin = !params.categoryId && Boolean(params.categorySlug);
  const isSearch = params.search.tokens.length > 0;
  const isCategoryFeed = Boolean(params.categoryId || params.categorySlug);

  const selectClause = useSlugJoin
    ? IMAGE_WITH_INNER_CATEGORY_V2_SELECT
    : IMAGE_WITH_CATEGORY_V2_SELECT;

  let query = supabase
    .from("images")
    .select(
      selectClause,
      params.includeTotalCount && !isSearch ? { count: "exact" } : undefined
    );

  if (isCategoryFeed && !isSearch) {
    query = query.order("is_featured", { ascending: false });
  }

  query = query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(isSearch ? SEARCH_FETCH_LIMIT : params.limit + 1);

  if (params.categoryId) {
    query = query.eq("category_id", params.categoryId);
  } else if (params.categorySlug) {
    query = query.eq("category.slug", params.categorySlug);
  }

  if (isSearch) {
    const categories = await getCategories();
    const searchableCategories = params.categoryId
      ? categories.filter((cat) => cat.id === params.categoryId)
      : params.categorySlug
        ? categories.filter((cat) => cat.slug === params.categorySlug)
        : categories;

    for (const token of params.search.tokens) {
      const matchingCategoryIds = findMatchingCategoryIds(
        searchableCategories,
        token
      );
      const orClause = buildPostgrestTokenOrClause(
        token,
        matchingCategoryIds,
        "ov",
        params.search.phrase ? [params.search.phrase] : []
      );
      query = query.or(orClause.slice(3, -1));
    }
  } else if (params.parsedCursor) {
    const { isFeatured, createdAt, id } = params.parsedCursor;
    if (isCategoryFeed && isFeatured !== null) {
      if (isFeatured) {
        query = query.or(
          `and(is_featured.eq.true,created_at.lt."${createdAt}"),and(is_featured.eq.true,created_at.eq."${createdAt}",id.lt.${id}),is_featured.eq.false`
        );
      } else {
        query = query
          .eq("is_featured", false)
          .or(
            `created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`
          );
      }
    } else {
      query = query.or(
        `created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`
      );
    }
  }

  const { data, count, error } = await query;

  if (error) {
    console.error("Failed to fetch feed page:", error.message);
    throw new Error("Could not load designs.");
  }

  const rows = (data ?? []) as unknown as RawImageRow[];

  if (isSearch) {
    const categories = await getCategories();
    const mapped = rows.map(mapImageRowToFeedItem);
    const sorted = sortSearchResults(mapped, params.search, categories);
    const safeOffset = Math.max(0, params.offset);
    const slice = sorted.slice(safeOffset, safeOffset + params.limit);
    const hasMore = safeOffset + slice.length < sorted.length;
    const nextCursor = hasMore
      ? encodeSearchOffsetCursor(safeOffset + slice.length)
      : null;

    return {
      items: slice,
      nextCursor,
      hasMore,
      ...(params.includeTotalCount ? { totalCount: sorted.length } : {}),
    };
  }

  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
  const items: FeedImageItem[] = pageRows.map(mapImageRowToFeedItem);

  const last = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeFeedCursor(
          last.created_at,
          last.id,
          isCategoryFeed ? Boolean(last.is_featured) : undefined
        )
      : null;

  return {
    items,
    nextCursor,
    hasMore,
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
      offset: 0,
      limit,
      includeTotalCount,
    });
  },
  ["feed-page-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.feedPages] }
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
  const search = parseSearchQuery(options.query);
  const includeTotalCount = Boolean(options.includeTotalCount);

  if (search.hasInput && search.tokens.length === 0) {
    return {
      items: [],
      nextCursor: null,
      hasMore: false,
      ...(includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  let searchOffset = 0;
  let parsedCursor: DecodedCursor | null = null;
  if (search.hasInput) {
    const explicitOffset =
      typeof options.offset === "number" && Number.isFinite(options.offset)
        ? Math.max(0, Math.trunc(options.offset))
        : null;
    if (explicitOffset !== null) {
      searchOffset = explicitOffset;
    } else if (cursorKey) {
      const decodedOffset = decodeSearchOffsetCursor(cursorKey);
      if (decodedOffset === null) {
        throw new FeedCursorError("Invalid search offset cursor.");
      }
      searchOffset = decodedOffset;
    }
  } else if (cursorKey) {
    parsedCursor = parseFeedCursor(cursorKey);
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
        hasMore: false,
        ...(includeTotalCount ? { totalCount: 0 } : {}),
      };
    }
    resolvedCategorySlug = slug;
  }

  if (!createPublicClient()) {
    return {
      items: [],
      nextCursor: null,
      hasMore: false,
      ...(includeTotalCount ? { totalCount: 0 } : {}),
    };
  }

  if (search.hasInput) {
    return queryFeedPageUncached({
      categoryId: resolvedCategoryId,
      categorySlug: resolvedCategorySlug,
      search,
      parsedCursor: null,
      offset: searchOffset,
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

const fetchCachedDesignSlides = unstable_cache(
  async (imageId: string): Promise<DesignSlide[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("design_images")
      .select("id, cloudinary_public_id, width, height, sort_order")
      .eq("image_id", imageId)
      .order("sort_order", { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    const slides: DesignSlide[] = [];
    for (const row of data ?? []) {
      const thumbUrl = safeFeedThumbUrl(row.cloudinary_public_id);
      const hdUrl = safeHdUrl(row.cloudinary_public_id);
      if (!thumbUrl || !hdUrl) continue;
      slides.push({
        id: row.id,
        cloudinaryPublicId: row.cloudinary_public_id,
        thumbUrl,
        hdUrl,
        width: row.width,
        height: row.height,
        sortOrder: row.sort_order,
      });
    }
    return slides;
  },
  ["design-slides-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.slides] }
);

export const getDesignSlides = cache(
  async (imageId: string): Promise<DesignSlide[]> => {
    if (!isValidUuid(imageId) || !createPublicClient()) return [];

    const cleanId = imageId.trim();
    try {
      const slides = await fetchCachedDesignSlides(cleanId);
      if (slides.length > 0) return slides;

      // Fallback cleanly to primary image if `design_images` is empty or pre-003.
      const design = await fetchCachedDesignBase(cleanId);
      if (!design) return [];
      const fallback = buildFallbackSlide(design);
      return fallback ? [fallback] : [];
    } catch (error) {
      console.error(
        "Failed to fetch design slides:",
        error instanceof Error ? error.message : error
      );
      return [];
    }
  }
);

const fetchCachedDesignBase = unstable_cache(
  async (id: string): Promise<FeedImageItem | null> => {
    const supabase = createPublicClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("images")
      .select(IMAGE_WITH_CATEGORY_V2_SELECT)
      .eq("id", id)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!data) return null;
    return mapImageRowToFeedItem(data as unknown as RawImageRow);
  },
  ["design-by-id-v2"],
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.designs] }
);

export const getDesignById = cache(
  async (id: string): Promise<DesignDetailItem | null> => {
    if (!isValidUuid(id) || !createPublicClient()) return null;

    const cleanId = id.trim();
    try {
      const [base, rawSlides] = await Promise.all([
        fetchCachedDesignBase(cleanId),
        fetchCachedDesignSlides(cleanId).catch(() => [] as DesignSlide[]),
      ]);

      if (!base) return null;

      let slides = rawSlides;
      if (slides.length === 0) {
        const fallback = buildFallbackSlide(base);
        slides = fallback ? [fallback] : [];
      }

      return {
        ...base,
        slideCount: Math.max(base.slideCount, slides.length, 1),
        slides,
      };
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

function fisherYatesShuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Model page "More like this" — 3-tier partition over cached catalog:
 *   Group 1: sameCategory && hasSharedTag
 *   Group 2: sameCategory || hasSharedTag (not in Group 1)
 *   Group 3: Everything else
 * Shuffles randomly within each group, excludes `imageId` + `excludeIds`,
 * and returns `{ items, hasMore }`.
 */
export async function getSimilarDesigns(
  imageId: string,
  options: { limit?: number; excludeIds?: readonly string[] } = {}
): Promise<SimpleFeedBatch | null> {
  if (!isValidUuid(imageId)) return null;
  if (!createPublicClient()) return { items: [], hasMore: false };

  const normalizedId = imageId.trim().toLowerCase();
  const requested = Number(options.limit ?? DEFAULT_SIMILAR_LIMIT);
  const boundedLimit = Number.isFinite(requested)
    ? Math.min(MAX_SIMILAR_LIMIT, Math.max(1, Math.trunc(requested)))
    : DEFAULT_SIMILAR_LIMIT;

  const excludeSet = sanitizeExcludeSet(
    options.excludeIds,
    MAX_SIMILAR_EXCLUDE_IDS
  );
  excludeSet.add(normalizedId);

  try {
    const catalog = await getCatalogItemsInRequest();
    const targetItem = catalog.find(
      (item) => item.id.toLowerCase() === normalizedId
    );

    let targetCategoryId: string;
    let targetTagSet: Set<string>;

    if (targetItem) {
      targetCategoryId = targetItem.categoryId;
      targetTagSet = normalizeTagSet(targetItem.tags);
    } else if (catalog.length < MAX_SIMILAR_CATALOG_ROWS) {
      return null;
    } else {
      const fallbackTarget = await fetchCachedDesignBase(normalizedId);
      if (!fallbackTarget) {
        return null;
      }
      targetCategoryId = fallbackTarget.categoryId;
      targetTagSet = normalizeTagSet(fallbackTarget.tags);
    }

    const group1: FeedImageItem[] = [];
    const group2: FeedImageItem[] = [];
    const group3: FeedImageItem[] = [];

    for (const item of catalog) {
      if (excludeSet.has(item.id.toLowerCase())) {
        continue;
      }

      const sameCategory = item.categoryId === targetCategoryId;
      const sharedTag = hasOverlappingNormalizedTag(item.tags, targetTagSet);

      if (sameCategory && sharedTag) {
        group1.push(item);
      } else if (sameCategory || sharedTag) {
        group2.push(item);
      } else {
        group3.push(item);
      }
    }

    const combined = [
      ...fisherYatesShuffle(group1),
      ...fisherYatesShuffle(group2),
      ...fisherYatesShuffle(group3),
    ];

    const hasMore = combined.length > boundedLimit;
    return {
      items: combined.slice(0, boundedLimit),
      hasMore,
    };
  } catch (error) {
    console.error(
      "Failed to fetch similar designs:",
      error instanceof Error ? error.message : error
    );
    return { items: [], hasMore: false };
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
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.settings] }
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
        (
          row
        ): row is typeof row & {
          id: string;
          image_id: string;
          body: string;
          created_at: string;
        } =>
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
  { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.beforeAfter] }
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
const SITEMAP_REVALIDATE_SECONDS = 86400;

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
  { revalidate: SITEMAP_REVALIDATE_SECONDS, tags: [FEED_CACHE_TAGS.sitemap] }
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
