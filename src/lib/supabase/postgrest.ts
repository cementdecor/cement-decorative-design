/**
 * Lightweight PostgREST fetch helpers for public read-only queries and health checks.
 * Avoids instantiating @supabase/supabase-js on latency/CPU-sensitive Worker routes.
 */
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
  thumbUrl: string;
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
    | { id: string; name: string; slug: string }
    | Array<{ id: string; name: string; slug: string }>
    | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const SEARCH_FETCH_LIMIT = 100;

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
    supabaseUrl: supabaseUrl.replace(/\/+$/, ""),
    supabaseAnonKey,
    cloudinaryCloudName,
  };
}

function buildRestHeaders(anonKey: string): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: "application/json",
  };
}

function buildThumbUrl(publicId: string, cloudName: string): string {
  const cleanId = publicId.replace(/^\/+/, "");
  const encodedPath = cleanId.split("/").map(encodeURIComponent).join("/");
  if (!cloudName) {
    return cleanId;
  }
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/w_480,c_limit,f_auto,q_auto:eco/${encodedPath}`;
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
    categorySlug: category?.slug ?? "all",
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: row.created_at,
    isFeatured: Boolean(row.is_featured),
    slideCount: extractSlideCount(row),
  };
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

  const normalizedCategory = options.categorySlug?.trim() || null;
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
  if (isSearch || (normalizedCategory && normalizedCategory !== "all")) {
    const catParams = new URLSearchParams({
      select: "id,name,slug",
      limit: "100",
    });
    if (!isSearch && normalizedCategory && normalizedCategory !== "all") {
      catParams.set("select", "id");
      catParams.set("slug", `eq.${normalizedCategory}`);
      catParams.set("limit", "1");
    }
    const catRes = await fetch(
      `${supabaseUrl}/rest/v1/categories?${catParams.toString()}`,
      { headers: buildRestHeaders(supabaseAnonKey) },
    );
    if (!catRes.ok) {
      return { ok: false, status: 500, error: "Failed to query categories." };
    }
    const cats = (await catRes.json()) as SearchableCategory[];
    allCategories = cats;
    if (normalizedCategory && normalizedCategory !== "all") {
      const match = isSearch
        ? cats.find((cat) => cat.slug === normalizedCategory)
        : cats[0];
      if (!match) {
        return { ok: true, items: [], nextCursor: null, hasMore: false, isSearch };
      }
      resolvedCategoryId = match.id;
    }
  }

  const isCategoryFeed = Boolean(resolvedCategoryId);
  const selectCols =
    "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,is_featured,design_images(count),categories!images_category_id_fkey!inner(id,name,slug)";

  const params = new URLSearchParams({
    select: selectCols,
    order:
      isCategoryFeed && !isSearch
        ? "is_featured.desc,created_at.desc,id.desc"
        : "created_at.desc,id.desc",
    limit: String(isSearch ? SEARCH_FETCH_LIMIT : safeLimit + 1),
  });

  if (resolvedCategoryId) {
    params.set("category_id", `eq.${resolvedCategoryId}`);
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

export async function queryPublicSimilarDesignsRest(
  imageId: string,
  limit = 16,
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

  const targetParams = new URLSearchParams({
    select: "id,category_id,tags",
    id: `eq.${imageId}`,
    limit: "1",
  });
  const targetRes = await fetch(
    `${supabaseUrl}/rest/v1/images?${targetParams.toString()}`,
    { headers: buildRestHeaders(supabaseAnonKey) },
  );
  if (!targetRes.ok) {
    return { ok: false, status: 500, error: "Failed to load target design." };
  }
  const targets = (await targetRes.json()) as Array<{
    id: string;
    category_id: string;
    tags: string[] | null;
  }>;
  if (!targets.length) {
    return { ok: false, status: 404, error: "Design not found." };
  }

  const target = targets[0];
  const targetTagSet = new Set(
    Array.isArray(target.tags)
      ? target.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : [],
  );

  const selectCols =
    "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,is_featured,design_images(count),categories!images_category_id_fkey!inner(id,name,slug)";
  const candParams = new URLSearchParams({
    select: selectCols,
    id: `neq.${imageId}`,
    order: "created_at.desc,id.desc",
    limit: "200",
  });
  const candRes = await fetch(
    `${supabaseUrl}/rest/v1/images?${candParams.toString()}`,
    { headers: buildRestHeaders(supabaseAnonKey) },
  );

  if (!candRes.ok) {
    return { ok: false, status: 500, error: "Failed to load similar designs." };
  }

  const candidates = (await candRes.json()) as RawImageRow[];
  const group1: PublicFeedDesignItem[] = [];
  const group2: PublicFeedDesignItem[] = [];
  const group3: PublicFeedDesignItem[] = [];

  for (const row of candidates) {
    const item = mapRawRow(row, cloudinaryCloudName);
    const sameCategory = row.category_id === target.category_id;
    const sharedTag =
      targetTagSet.size > 0 &&
      item.tags.some((tag) => targetTagSet.has(tag.trim().toLowerCase()));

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

  const safeLimit = Math.min(Math.max(limit, 1), 20);
  const hasMore = combined.length > safeLimit;
  return {
    ok: true,
    items: combined.slice(0, safeLimit),
    hasMore,
  };
}
