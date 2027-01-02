/**
 * Lightweight PostgREST fetch helpers for public read-only queries and health checks.
 * Avoids instantiating @supabase/supabase-js on latency/CPU-sensitive Worker routes.
 */
import {
  CLOUDINARY_PRESETS,
  isValidCloudinaryPublicId,
} from "../cloudinary";
import {
  buildPostgrestTokenOrClause,
  decodeSearchOffsetCursor,
  encodeSearchOffsetCursor,
  findMatchingCategoryIds,
  parseSearchQuery,
  sortSearchResults,
  type SearchableCategory,
} from "../search";

export interface PostgrestRuntimeEnv {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  cloudinaryCloudName?: string;
}

export interface PublicFeedDesignItem {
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

export interface PublicDesignSlide {
  id: string;
  cloudinaryPublicId: string;
  thumbUrl: string;
  hdUrl: string;
  width: number;
  height: number;
  sortOrder: number;
}

interface RawImageRow {
  id: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  title: string;
  description: string | null;
  category_id: string;
  tags: string[] | null;
  created_at: string;
  is_featured?: boolean | null;
  design_images?: Array<{ count?: number | null }> | null;
  categories:
    | { id?: string; name: string; slug: string }
    | Array<{ id?: string; name: string; slug: string }>
    | null;
}

interface RawSlideRow {
  id: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  sort_order: number;
}

interface RawFallbackImageRow {
  id: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const CLOUD_NAME_PATTERN = /^[a-z0-9_-]+$/i;

const SEARCH_FETCH_LIMIT = 100;
const SIMILAR_FETCH_LIMIT = 200;
const DEFAULT_SIMILAR_LIMIT = 16;
const MAX_SIMILAR_LIMIT = 20;

const IMAGE_SELECT_COLS =
  "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,is_featured,design_images(count),categories!images_category_id_fkey(id,name,slug)";

const IMAGE_SELECT_COLS_INNER_CATEGORY =
  "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,is_featured,design_images(count),categories!images_category_id_fkey!inner(id,name,slug)";

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

function resolveEnv(runtimeEnv?: PostgrestRuntimeEnv) {
  const supabaseUrl =
    runtimeEnv?.supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const supabaseAnonKey =
    runtimeEnv?.supabaseAnonKey ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";
  const cloudinaryCloudName =
    runtimeEnv?.cloudinaryCloudName ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    "";

  return {
    supabaseUrl: supabaseUrl.trim().replace(/\/+$/, ""),
    supabaseAnonKey,
    cloudinaryCloudName: cloudinaryCloudName.trim(),
  };
}

function buildRestHeaders(anonKey: string): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: "application/json",
  };
}

async function safeCancelBody(res: Response | null | undefined): Promise<void> {
  if (!res?.body) return;
  try {
    await res.body.cancel();
  } catch {
    // Ignore stream cancellation errors.
  }
}

function buildCloudinaryUrl(
  publicId: string | null | undefined,
  cloudName: string,
  transformation: string,
): string | null {
  const trimmedCloud = cloudName.trim();
  if (!trimmedCloud || !CLOUD_NAME_PATTERN.test(trimmedCloud)) {
    return null;
  }
  if (!publicId || !isValidCloudinaryPublicId(publicId)) {
    return null;
  }
  const encodedPath = publicId
    .trim()
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `https://res.cloudinary.com/${encodeURIComponent(trimmedCloud)}/image/upload/${transformation}/${encodedPath}`;
}

function buildThumbUrl(
  publicId: string | null | undefined,
  cloudName: string,
): string | null {
  return buildCloudinaryUrl(publicId, cloudName, CLOUDINARY_PRESETS.feedThumb);
}

function buildHdUrl(
  publicId: string | null | undefined,
  cloudName: string,
): string | null {
  return buildCloudinaryUrl(publicId, cloudName, CLOUDINARY_PRESETS.hd);
}

function toBase64Url(raw: string): string {
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): string {
  const normalized = token.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  return atob(`${normalized}${"=".repeat(padding)}`);
}

function encodeCursor(
  createdAt: string,
  id: string,
  isFeatured?: boolean,
): string {
  if (typeof isFeatured === "boolean") {
    return toBase64Url(`${isFeatured ? "1" : "0"}|${createdAt}|${id}`);
  }
  return toBase64Url(`${createdAt}|${id}`);
}

export function decodeCursor(
  cursor: string,
): { isFeatured: boolean | null; createdAt: string; id: string } | null {
  if (!cursor || cursor.length > 180) return null;
  try {
    const decoded = fromBase64Url(cursor);
    const parts = decoded.split("|");
    if (parts.length === 3) {
      const [flag, createdAt, id] = parts;
      if (
        (flag !== "0" && flag !== "1") ||
        !ISO_TIMESTAMP_REGEX.test(createdAt) ||
        !isValidUuid(id)
      ) {
        return null;
      }
      if (!Number.isFinite(Date.parse(createdAt))) return null;
      return { isFeatured: flag === "1", createdAt, id };
    }
    if (parts.length === 2) {
      const [createdAt, id] = parts;
      if (!ISO_TIMESTAMP_REGEX.test(createdAt) || !isValidUuid(id)) {
        return null;
      }
      if (!Number.isFinite(Date.parse(createdAt))) return null;
      return { isFeatured: null, createdAt, id };
    }
    return null;
  } catch {
    return null;
  }
}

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

function mapRawRow(row: RawImageRow, cloudName: string): PublicFeedDesignItem {
  const category = Array.isArray(row.categories)
    ? row.categories[0]
    : row.categories;

  return {
    id: row.id,
    cloudinaryPublicId: row.cloudinary_public_id,
    thumbUrl: buildThumbUrl(row.cloudinary_public_id, cloudName),
    width: row.width,
    height: row.height,
    title: row.title,
    description: row.description ?? "",
    categoryId: category?.id ?? row.category_id,
    categoryName: category?.name ?? "Design",
    categorySlug: category?.slug ?? "",
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: row.created_at,
    isFeatured: Boolean(row.is_featured),
    slideCount: extractSlideCount(row),
  };
}

function normalizeTagSet(
  tags: readonly string[] | null | undefined,
): Set<string> {
  const normalized = new Set<string>();
  if (!Array.isArray(tags)) return normalized;
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const cleaned = tag.trim().toLowerCase();
    if (cleaned) normalized.add(cleaned);
  }
  return normalized;
}

function hasOverlappingNormalizedTag(
  tags: readonly string[] | null | undefined,
  targetTags: ReadonlySet<string>,
): boolean {
  if (targetTags.size === 0 || !Array.isArray(tags) || tags.length === 0) {
    return false;
  }
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const cleaned = tag.trim().toLowerCase();
    if (cleaned && targetTags.has(cleaned)) return true;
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

export async function pingDatabaseRest(
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<{ ok: boolean; status: number; message?: string }> {
  const { supabaseUrl, supabaseAnonKey } = resolveEnv(runtimeEnv);
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, message: "Supabase configuration missing" };
  }

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/categories?select=id&limit=1`,
      {
        method: "GET",
        headers: buildRestHeaders(supabaseAnonKey),
      },
    );
    if (!res.ok) {
      return {
        ok: false,
        status: 503,
        message: `Supabase health check returned ${res.status}`,
      };
    }
    await res.body?.cancel();
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 503, message: "Database unreachable" };
  }
}

export async function queryPublicImagesPageRest(
  options: {
    limit?: number;
    cursor?: string | null;
    offset?: number;
    categorySlug?: string | null;
    q?: string | null;
  },
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | {
      ok: true;
      items: PublicFeedDesignItem[];
      nextCursor: string | null;
      hasMore: boolean;
      isSearch: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const { supabaseUrl, supabaseAnonKey, cloudinaryCloudName } =
    resolveEnv(runtimeEnv);
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: "Supabase configuration missing." };
  }

  const rawLimit = options.limit ?? 20;
  const safeLimit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 20, 1), 40);

  const normalizedCategory = options.categorySlug?.trim().toLowerCase() || null;
  const search = parseSearchQuery(options.q ?? undefined);
  const isSearch = search.hasInput;

  if (isSearch && search.tokens.length === 0) {
    return { ok: true, items: [], nextCursor: null, hasMore: false, isSearch: true };
  }

  let searchOffset = 0;
  let decodedCursor: { isFeatured: boolean | null; createdAt: string; id: string } | null = null;

  if (isSearch) {
    if (typeof options.offset === "number" && Number.isFinite(options.offset)) {
      searchOffset = Math.max(0, Math.trunc(options.offset));
    } else if (options.cursor && options.cursor.trim().length > 0) {
      const parsedOffset = decodeSearchOffsetCursor(options.cursor);
      if (parsedOffset === null) {
        return { ok: false, status: 400, error: "Invalid search offset cursor." };
      }
      searchOffset = parsedOffset;
    }
  } else if (options.cursor && options.cursor.trim().length > 0) {
    decodedCursor = decodeCursor(options.cursor.trim());
    if (!decodedCursor) {
      return { ok: false, status: 400, error: "Invalid cursor parameter." };
    }
  }

  let resolvedCategoryId: string | null = null;
  let allCategories: SearchableCategory[] = [];
  const hasCategoryFilter = Boolean(
    normalizedCategory && normalizedCategory !== "all",
  );
  const useCategorySlugJoin = !isSearch && hasCategoryFilter;

  if (isSearch) {
    const catParams = new URLSearchParams({
      select: "id,name,slug",
      limit: "100",
    });
    const catRes = await fetch(
      `${supabaseUrl}/rest/v1/categories?${catParams.toString()}`,
      { headers: buildRestHeaders(supabaseAnonKey) },
    );
    if (!catRes.ok) {
      return { ok: false, status: 500, error: "Failed to query categories." };
    }
    const cats = (await catRes.json()) as SearchableCategory[];
    allCategories = cats;
    if (hasCategoryFilter) {
      const match = cats.find((cat) => cat.slug === normalizedCategory);
      if (!match) {
        return { ok: true, items: [], nextCursor: null, hasMore: false, isSearch };
      }
      resolvedCategoryId = match.id;
    }
  }

  const isCategoryFeed = Boolean(resolvedCategoryId || useCategorySlugJoin);

  const params = new URLSearchParams({
    select: useCategorySlugJoin
      ? IMAGE_SELECT_COLS_INNER_CATEGORY
      : IMAGE_SELECT_COLS,
    order:
      isCategoryFeed && !isSearch
        ? "is_featured.desc,created_at.desc,id.desc"
        : "created_at.desc,id.desc",
    limit: String(isSearch ? SEARCH_FETCH_LIMIT : safeLimit + 1),
  });

  if (resolvedCategoryId) {
    params.set("category_id", `eq.${resolvedCategoryId}`);
  } else if (useCategorySlugJoin && normalizedCategory) {
    params.set("categories.slug", `eq.${normalizedCategory}`);
  }

  const andGroups: string[] = [];

  if (!isSearch && decodedCursor) {
    const { isFeatured, createdAt, id } = decodedCursor;
    if (isCategoryFeed && isFeatured !== null) {
      if (isFeatured) {
        andGroups.push(
          `or(and(is_featured.eq.true,created_at.lt."${createdAt}"),and(is_featured.eq.true,created_at.eq."${createdAt}",id.lt.${id}),is_featured.eq.false)`,
        );
      } else {
        params.set("is_featured", "eq.false");
        andGroups.push(
          `or(created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id}))`,
        );
      }
    } else {
      andGroups.push(
        `or(created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id}))`,
      );
    }
  }

  if (search.tokens.length > 0) {
    const searchableCategories = resolvedCategoryId
      ? allCategories.filter((cat) => cat.id === resolvedCategoryId)
      : allCategories;

    for (const token of search.tokens) {
      const matchingCategoryIds = findMatchingCategoryIds(
        searchableCategories,
        token,
      );
      andGroups.push(
        buildPostgrestTokenOrClause(
          token,
          matchingCategoryIds,
          "ov",
          search.phrase ? [search.phrase] : [],
        ),
      );
    }
  }

  if (andGroups.length === 1) {
    params.set("or", andGroups[0].slice(2));
  } else if (andGroups.length > 1) {
    params.set("and", `(${andGroups.join(",")})`);
  }

  const res = await fetch(`${supabaseUrl}/rest/v1/images?${params.toString()}`, {
    headers: buildRestHeaders(supabaseAnonKey),
  });

  if (!res.ok) {
    return { ok: false, status: 500, error: "Failed to load designs." };
  }

  const rows = (await res.json()) as RawImageRow[];

  if (isSearch) {
    const mapped = rows.map((row) => mapRawRow(row, cloudinaryCloudName));
    const sorted = sortSearchResults(mapped, search, allCategories);
    const slice = sorted.slice(searchOffset, searchOffset + safeLimit);
    const hasMore = searchOffset + slice.length < sorted.length;
    const nextCursor = hasMore
      ? encodeSearchOffsetCursor(searchOffset + slice.length)
      : null;
    return { ok: true, items: slice, nextCursor, hasMore, isSearch: true };
  }

  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const items = pageRows.map((row) => mapRawRow(row, cloudinaryCloudName));
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeCursor(
          lastRow.created_at,
          lastRow.id,
          isCategoryFeed ? Boolean(lastRow.is_featured) : undefined,
        )
      : null;

  return { ok: true, items, nextCursor, hasMore, isSearch: false };
}

export async function queryPublicDesignSlidesRest(
  imageId: string,
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | { ok: true; slides: PublicDesignSlide[] }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(imageId)) {
    return { ok: false, status: 400, error: "Invalid design ID." };
  }

  const { supabaseUrl, supabaseAnonKey, cloudinaryCloudName } =
    resolveEnv(runtimeEnv);
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: "Supabase configuration missing." };
  }

  const cleanId = imageId.trim().toLowerCase();
  const headers = buildRestHeaders(supabaseAnonKey);

  const slidesParams = new URLSearchParams({
    select: "id,cloudinary_public_id,width,height,sort_order",
    image_id: `eq.${cleanId}`,
    order: "sort_order.asc",
  });
  const fallbackParams = new URLSearchParams({
    select: "id,cloudinary_public_id,width,height",
    id: `eq.${cleanId}`,
    limit: "1",
  });

  try {
    // Run primary slide list and fallback base row in parallel to guarantee 1 RTT
    // even when `design_images` is empty (fallback) or the design does not exist (404).
    const [slidesRes, fallbackRes] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/design_images?${slidesParams.toString()}`, {
        headers,
      }),
      fetch(`${supabaseUrl}/rest/v1/images?${fallbackParams.toString()}`, {
        headers,
      }).catch(() => null),
    ]);

    if (!slidesRes.ok) {
      await safeCancelBody(slidesRes);
      await safeCancelBody(fallbackRes);
      return { ok: false, status: 500, error: "Could not load design slides." };
    }

    const rawSlides = (await slidesRes.json()) as RawSlideRow[];
    const slides: PublicDesignSlide[] = [];
    for (const row of rawSlides) {
      const thumbUrl = buildThumbUrl(
        row.cloudinary_public_id,
        cloudinaryCloudName,
      );
      const hdUrl = buildHdUrl(row.cloudinary_public_id, cloudinaryCloudName);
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

    if (slides.length > 0) {
      await safeCancelBody(fallbackRes);
      return { ok: true, slides };
    }

    if (!fallbackRes || !fallbackRes.ok) {
      await safeCancelBody(fallbackRes);
      return { ok: false, status: 500, error: "Could not load design slides." };
    }

    const fallbackRows = (await fallbackRes.json()) as RawFallbackImageRow[];
    const primary = fallbackRows[0];
    if (!primary) {
      return { ok: false, status: 404, error: "Design not found." };
    }

    const thumbUrl = buildThumbUrl(
      primary.cloudinary_public_id,
      cloudinaryCloudName,
    );
    const hdUrl = buildHdUrl(primary.cloudinary_public_id, cloudinaryCloudName);
    if (!thumbUrl || !hdUrl) {
      return { ok: false, status: 404, error: "Design not found." };
    }

    return {
      ok: true,
      slides: [
        {
          id: `primary-${primary.id}`,
          cloudinaryPublicId: primary.cloudinary_public_id,
          thumbUrl,
          hdUrl,
          width: primary.width,
          height: primary.height,
          sortOrder: 0,
        },
      ],
    };
  } catch {
    return { ok: false, status: 500, error: "Could not load design slides." };
  }
}

export async function queryPublicSimilarDesignsRest(
  imageId: string,
  limit = DEFAULT_SIMILAR_LIMIT,
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | { ok: true; items: PublicFeedDesignItem[]; hasMore: boolean }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(imageId)) {
    return { ok: false, status: 400, error: "Invalid design ID." };
  }

  const { supabaseUrl, supabaseAnonKey, cloudinaryCloudName } =
    resolveEnv(runtimeEnv);
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: "Supabase configuration missing." };
  }

  const normalizedId = imageId.trim().toLowerCase();
  const requestedLimit = Number(limit);
  const safeLimit = Number.isFinite(requestedLimit)
    ? Math.min(MAX_SIMILAR_LIMIT, Math.max(1, Math.trunc(requestedLimit)))
    : DEFAULT_SIMILAR_LIMIT;

  const headers = buildRestHeaders(supabaseAnonKey);
  const targetParams = new URLSearchParams({
    select: "id,category_id,tags",
    id: `eq.${normalizedId}`,
    limit: "1",
  });
  const candParams = new URLSearchParams({
    select: IMAGE_SELECT_COLS,
    id: `neq.${normalizedId}`,
    order: "created_at.desc,id.desc",
    limit: String(SIMILAR_FETCH_LIMIT),
  });

  try {
    // Run target lookup and bounded candidate fetch in parallel (1 RTT total).
    const [targetRes, candRes] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/images?${targetParams.toString()}`, {
        headers,
      }),
      fetch(`${supabaseUrl}/rest/v1/images?${candParams.toString()}`, {
        headers,
      }),
    ]);

    if (!targetRes.ok) {
      await safeCancelBody(targetRes);
      await safeCancelBody(candRes);
      return { ok: false, status: 500, error: "Could not load similar designs." };
    }

    const targets = (await targetRes.json()) as Array<{
      id: string;
      category_id: string;
      tags: string[] | null;
    }>;
    if (!targets.length) {
      await safeCancelBody(candRes);
      return { ok: false, status: 404, error: "Design not found." };
    }

    if (!candRes.ok) {
      await safeCancelBody(candRes);
      return { ok: false, status: 500, error: "Could not load similar designs." };
    }

    const target = targets[0];
    const targetTagSet = normalizeTagSet(target.tags);
    const candidates = (await candRes.json()) as RawImageRow[];

    const group1: RawImageRow[] = [];
    const group2: RawImageRow[] = [];
    const group3: RawImageRow[] = [];

    for (const row of candidates) {
      const sameCategory = row.category_id === target.category_id;
      const sharedTag = hasOverlappingNormalizedTag(row.tags, targetTagSet);

      if (sameCategory && sharedTag) {
        group1.push(row);
      } else if (sameCategory || sharedTag) {
        group2.push(row);
      } else {
        group3.push(row);
      }
    }

    const combined = [
      ...fisherYatesShuffle(group1),
      ...fisherYatesShuffle(group2),
      ...fisherYatesShuffle(group3),
    ];

    const hasMore = combined.length > safeLimit;
    const items = combined
      .slice(0, safeLimit)
      .map((row) => mapRawRow(row, cloudinaryCloudName));

    return { ok: true, items, hasMore };
  } catch {
    return { ok: false, status: 500, error: "Could not load similar designs." };
  }
}

const HOME_CATALOG_BATCH_SIZE = 1000;
const HOME_CATALOG_MAX_ROWS = 5000;

export async function queryPublicHomeCatalogRest(
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | { ok: true; items: PublicFeedDesignItem[] }
  | { ok: false; status: number; error: string }
> {
  const { supabaseUrl, supabaseAnonKey, cloudinaryCloudName } =
    resolveEnv(runtimeEnv);
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: "Supabase configuration missing." };
  }

  const headers = buildRestHeaders(supabaseAnonKey);

  const popularPromise = fetch(
    `${supabaseUrl}/rest/v1/rpc/get_popular_image_ids`,
    {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_limit: 10 }),
    },
  )
    .then(async (res) => {
      if (!res.ok) {
        await safeCancelBody(res);
        return [] as string[];
      }
      const rows = (await res.json()) as Array<{ image_id?: string }>;
      return rows
        .map((r) => r.image_id)
        .filter((id): id is string => typeof id === "string" && isValidUuid(id));
    })
    .catch(() => [] as string[]);

  const catalogPromise = (async (): Promise<RawImageRow[] | null> => {
    const allRows: RawImageRow[] = [];
    for (
      let offset = 0;
      offset < HOME_CATALOG_MAX_ROWS;
      offset += HOME_CATALOG_BATCH_SIZE
    ) {
      const params = new URLSearchParams({
        select: IMAGE_SELECT_COLS,
        order: "created_at.desc,id.desc",
        limit: String(HOME_CATALOG_BATCH_SIZE),
        offset: String(offset),
      });
      const res = await fetch(
        `${supabaseUrl}/rest/v1/images?${params.toString()}`,
        { headers },
      );
      if (!res.ok) {
        await safeCancelBody(res);
        return null;
      }
      const batch = (await res.json()) as RawImageRow[];
      allRows.push(...batch);
      if (batch.length < HOME_CATALOG_BATCH_SIZE) {
        break;
      }
    }
    return allRows;
  })();

  try {
    const [popularIds, rawRows] = await Promise.all([
      popularPromise,
      catalogPromise,
    ]);
    if (!rawRows) {
      return { ok: false, status: 500, error: "Could not load designs." };
    }

    const catalog = rawRows.map((row) => mapRawRow(row, cloudinaryCloudName));
    const byId = new Map<string, PublicFeedDesignItem>();
    for (const item of catalog) {
      byId.set(item.id, item);
    }

    const ordered: PublicFeedDesignItem[] = [];
    const placed = new Set<string>();

    for (const id of popularIds) {
      const match = byId.get(id);
      if (match && !placed.has(match.id)) {
        placed.add(match.id);
        ordered.push(match);
      }
    }

    for (const item of catalog) {
      if (item.isFeatured && !placed.has(item.id)) {
        placed.add(item.id);
        ordered.push(item);
      }
    }

    for (const item of catalog) {
      if (!placed.has(item.id)) {
        placed.add(item.id);
        ordered.push(item);
      }
    }

    return { ok: true, items: ordered };
  } catch {
    return { ok: false, status: 500, error: "Could not load designs." };
  }
}
