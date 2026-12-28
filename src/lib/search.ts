export const MAX_SEARCH_QUERY_LENGTH = 120;
export const MAX_SEARCH_TOKENS = 5;

export interface ParsedSearchQuery {
  hasInput: boolean;
  phrase: string;
  tokens: string[];
}

export interface SearchableCategory {
  id: string;
  name: string;
  slug: string;
}

/**
 * Clamp and strip ASCII control characters while preserving visible punctuation
 * so users can literally search characters like `\`, `_`, `%`, `*`, `)`, `"`, `,`.
 */
export function normalizeSearchInput(raw: string | null | undefined): string {
  return (raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

/**
 * Parse a user search query into a normalized phrase and deduplicated tokens.
 */
export function parseSearchQuery(raw: string | undefined): ParsedSearchQuery {
  if (raw === undefined || raw === "") {
    return { hasInput: false, phrase: "", tokens: [] };
  }

  const clamped = normalizeSearchInput(raw).trim();
  if (!clamped) {
    return { hasInput: true, phrase: "", tokens: [] };
  }

  const phrase = clamped.replace(/\s+/g, " ").toLowerCase();
  if (!phrase) {
    return { hasInput: true, phrase: "", tokens: [] };
  }

  const tokens: string[] = [];
  for (const part of phrase.split(" ")) {
    if (part && !tokens.includes(part)) {
      tokens.push(part);
      if (tokens.length >= MAX_SEARCH_TOKENS) break;
    }
  }

  return { hasInput: true, phrase, tokens };
}

/**
 * Escape a literal substring for use inside a PostgREST `or(...)` / `and(...)`
 * `ilike` filter value wrapped in double quotes: `title.ilike."*...*"`.
 *
 * Two escaping layers apply in order:
 * 1. Postgres `ILIKE` treats `\`, `%`, `_` as special; PostgREST also maps
 *    unescaped `*` to `%`. Prefix all four with `\`.
 * 2. PostgREST's double-quoted parser unescapes `\\` -> `\` and `\"` -> `"`.
 *    Double every backslash and escape double quotes so the literal Postgres
 *    pattern reaches Postgres intact (preventing trailing `\` 22025 errors and
 *    wildcard injection via `_`, `%`, `*`, or `)`).
 */
export function escapePostgrestIlikePattern(value: string): string {
  const pgEscaped = value.replace(/[\\_%*]/g, "\\$&");
  const postgrestEscaped = pgEscaped
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
  return `"*${postgrestEscaped}*"`;
}

/**
 * Guard tag array lookups (`tags.cs.{"..."}`) against PostgREST logic-tree and
 * Postgres array-literal syntax delimiters (`{`, `}`, `\`, `"`, `(`, `)`, `,`).
 * Unsafe tokens are still searched literally via `title.ilike` / `description.ilike`.
 */
export function canUseInPostgrestTagArray(token: string): boolean {
  return token.length > 0 && !/[{}\\"(),]/.test(token);
}

/**
 * Return category IDs whose name or slug contains `token` (case-insensitive).
 * Requires at least 2 characters so single-letter searches like "a" don't match
 * every category name in the studio catalog.
 */
export function findMatchingCategoryIds(
  categories: readonly SearchableCategory[],
  token: string,
): string[] {
  const needle = token.trim().toLowerCase();
  if (needle.length < 2 || categories.length === 0) {
    return [];
  }

  const matched: string[] = [];
  for (const cat of categories) {
    if (
      cat.name.toLowerCase().includes(needle) ||
      cat.slug.toLowerCase().includes(needle)
    ) {
      matched.push(cat.id);
    }
  }
  return matched;
}

/**
 * Build a PostgREST `or(...)` clause matching a single token against title,
 * description, tags (when syntactically safe), and matching category IDs.
 */
export function buildPostgrestTokenOrClause(
  token: string,
  matchingCategoryIds: readonly string[] = [],
  tagOperator: "cs" | "ov" = "cs",
  extraTagCandidates: readonly string[] = [],
): string {
  const pattern = escapePostgrestIlikePattern(token);
  const clauses = [
    `title.ilike.${pattern}`,
    `description.ilike.${pattern}`,
  ];

  const safeTags = Array.from(
    new Set([token, ...extraTagCandidates].filter(canUseInPostgrestTagArray)),
  );
  if (safeTags.length > 0) {
    const formatted = safeTags.map((t) => `"${t}"`).join(",");
    clauses.push(`tags.${tagOperator}.{${formatted}}`);
  }

  if (matchingCategoryIds.length > 0) {
    clauses.push(`category_id.in.(${matchingCategoryIds.join(",")})`);
  }

  return `or(${clauses.join(",")})`;
}

export interface SearchSortableItem {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  tags: readonly string[];
  createdAt: string;
}

const SEARCH_OFFSET_PREFIX = "offset:";

export function encodeSearchOffsetCursor(offset: number): string {
  const safeOffset = Math.max(0, Math.trunc(offset));
  return `${SEARCH_OFFSET_PREFIX}${safeOffset}`;
}

export function decodeSearchOffsetCursor(cursor: string | null | undefined): number | null {
  if (!cursor) return null;
  const trimmed = cursor.trim();
  if (!trimmed.startsWith(SEARCH_OFFSET_PREFIX)) return null;
  const raw = trimmed.slice(SEARCH_OFFSET_PREFIX.length);
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 10000) return null;
  return parsed;
}

/**
 * Pure relevance sort for search results (no taste/IDF).
 * Weights:
 * - Exact phrase in title (+10) / exact phrase tag (+10)
 * - Exact tag token match (+8)
 * - Title token match (startsWith +6, substring +4)
 * - Category name/slug token match (+4)
 * - Partial tag match (+3)
 * - Description match (+2)
 * Tie-break: createdAt DESC, id DESC.
 */
export function sortSearchResults<T extends SearchSortableItem>(
  items: readonly T[],
  parsedQuery: ParsedSearchQuery,
  categories: readonly SearchableCategory[] = [],
): T[] {
  if (!parsedQuery.phrase && parsedQuery.tokens.length === 0) {
    return [...items];
  }

  const categoryById = new Map<string, SearchableCategory>();
  for (const cat of categories) {
    categoryById.set(cat.id, cat);
  }

  const phrase = parsedQuery.phrase.toLowerCase();
  const tokens = parsedQuery.tokens;

  const scored = items.map((item) => {
    let score = 0;
    const titleLower = (item.title ?? "").toLowerCase();
    const descLower = (item.description ?? "").toLowerCase();
    const cat = categoryById.get(item.categoryId);
    const catNameLower = (cat?.name ?? item.categoryName ?? "").toLowerCase();
    const catSlugLower = (cat?.slug ?? item.categorySlug ?? "").toLowerCase();
    const tagsLower = item.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    const titleWords = titleLower.split(/\s+/).filter(Boolean);

    if (phrase) {
      if (titleLower.includes(phrase)) {
        score += 10;
      }
      if (tagsLower.includes(phrase)) {
        score += 10;
      }
    }

    for (const token of tokens) {
      const hasExactTag = tagsLower.includes(token);
      if (hasExactTag) {
        score += 8;
      } else if (tagsLower.some((t) => t.includes(token))) {
        score += 3;
      }

      if (
        titleLower.startsWith(token) ||
        titleWords.some((word) => word.startsWith(token))
      ) {
        score += 6;
      } else if (titleLower.includes(token)) {
        score += 4;
      }

      if (catNameLower.includes(token) || catSlugLower.includes(token)) {
        score += 4;
      }

      if (descLower.includes(token)) {
        score += 2;
      }
    }

    const createdMs = Date.parse(item.createdAt);
    return {
      item,
      score,
      createdMs: Number.isFinite(createdMs) ? createdMs : 0,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.createdMs !== a.createdMs) return b.createdMs - a.createdMs;
    if (b.item.createdAt !== a.item.createdAt) {
      return b.item.createdAt > a.item.createdAt ? 1 : -1;
    }
    if (b.item.id !== a.item.id) {
      return b.item.id > a.item.id ? 1 : -1;
    }
    return 0;
  });

  return scored.map((entry) => entry.item);
}
