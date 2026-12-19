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
  const clamped = normalizeSearchInput(raw).trim();
  if (!clamped) {
    return { hasInput: false, phrase: "", tokens: [] };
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
