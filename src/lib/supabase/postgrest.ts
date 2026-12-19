/**
 * Lightweight PostgREST fetch helpers for public read-only queries and health checks.
 * Avoids instantiating @supabase/supabase-js on latency/CPU-sensitive Worker routes.
 */
import {
  buildPostgrestTokenOrClause,
  findMatchingCategoryIds,
  parseSearchQuery,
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
  categories:
    | { id: string; name: string; slug: string }
    | Array<{ id: string; name: string; slug: string }>
    | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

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

function encodeCursor(createdAt: string, id: string): string {
  return btoa(`${createdAt}|${id}`);
}

export function decodeCursor(
  cursor: string,
): { createdAt: string; id: string } | null {
  if (!cursor || cursor.length > 160) return null;
  try {
    const decoded = atob(cursor);
    const separator = decoded.lastIndexOf("|");
    if (separator <= 0) return null;
    const createdAt = decoded.slice(0, separator).trim();
    const id = decoded.slice(separator + 1).trim();
    if (!ISO_TIMESTAMP_REGEX.test(createdAt) || !isValidUuid(id)) return null;
    const parsedTime = Date.parse(createdAt);
    if (!Number.isFinite(parsedTime)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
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
  };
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
    categorySlug?: string | null;
    q?: string | null;
  },
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | {
      ok: true;
      items: PublicFeedDesignItem[];
      nextCursor: string | null;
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
  const safeLimit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 20, 1), 50);

  let decodedCursor: { createdAt: string; id: string } | null = null;
  if (options.cursor && options.cursor.trim().length > 0) {
    decodedCursor = decodeCursor(options.cursor.trim());
    if (!decodedCursor) {
      return { ok: false, status: 400, error: "Invalid cursor parameter." };
    }
  }

  const normalizedCategory = options.categorySlug?.trim() || null;
  const search = parseSearchQuery(options.q ?? undefined);
  const isSearch = search.hasInput;

  if (isSearch && search.tokens.length === 0) {
    return { ok: true, items: [], nextCursor: null, isSearch: true };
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
        return { ok: true, items: [], nextCursor: null, isSearch };
      }
      resolvedCategoryId = match.id;
    }
  }

  const params = new URLSearchParams({
    select:
      "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,categories!images_category_id_fkey!inner(id,name,slug)",
    order: "created_at.desc,id.desc",
    limit: String(safeLimit + 1),
  });

  if (resolvedCategoryId) {
    params.set("category_id", `eq.${resolvedCategoryId}`);
  }

  const andGroups: string[] = [];

  if (decodedCursor) {
    andGroups.push(
      `or(created_at.lt."${decodedCursor.createdAt}",and(created_at.eq."${decodedCursor.createdAt}",id.lt.${decodedCursor.id}))`,
    );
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
        buildPostgrestTokenOrClause(token, matchingCategoryIds, "cs"),
      );
    }
  }

  if (andGroups.length === 1) {
    // Strip leading "or", leaving "(...)" for PostgREST's top-level `or` param.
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
  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const items = pageRows.map((row) => mapRawRow(row, cloudinaryCloudName));
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow ? encodeCursor(lastRow.created_at, lastRow.id) : null;

  return { ok: true, items, nextCursor, isSearch };
}

export async function queryPublicSimilarDesignsRest(
  imageId: string,
  limit = 16,
  runtimeEnv?: PostgrestRuntimeEnv,
): Promise<
  | { ok: true; items: PublicFeedDesignItem[] }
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
      ? target.tags.map((t) => t.toLowerCase())
      : [],
  );

  const candParams = new URLSearchParams({
    select:
      "id,cloudinary_public_id,width,height,title,description,category_id,tags,created_at,categories!images_category_id_fkey!inner(id,name,slug)",
    id: `neq.${imageId}`,
    order: "created_at.desc,id.desc",
    limit: "80",
  });

  const candRes = await fetch(
    `${supabaseUrl}/rest/v1/images?${candParams.toString()}`,
    { headers: buildRestHeaders(supabaseAnonKey) },
  );
  if (!candRes.ok) {
    return { ok: false, status: 500, error: "Failed to load similar designs." };
  }

  const candidates = (await candRes.json()) as RawImageRow[];
  const scored = candidates.map((row) => {
    const item = mapRawRow(row, cloudinaryCloudName);
    let overlap = 0;
    for (const tag of item.tags) {
      if (targetTagSet.has(tag.toLowerCase())) overlap += 1;
    }
    const categoryScore = row.category_id === target.category_id ? 3 : 0;
    const score = categoryScore + overlap * 2;
    return { item, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.item.createdAt.localeCompare(a.item.createdAt);
  });

  const safeLimit = Math.min(Math.max(limit, 1), 24);
  return {
    ok: true,
    items: scored.slice(0, safeLimit).map((entry) => entry.item),
  };
}
