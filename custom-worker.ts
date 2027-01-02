import { WorkerEntrypoint } from "cloudflare:workers";
// @ts-ignore `.open-next/worker.js` is generated during `opennextjs-cloudflare build`.
import openNextHandler from "./.open-next/worker.js";
import { isValidCategorySlug } from "./src/lib/admin-helpers";
import {
  isValidUuid,
  pingDatabaseRest,
  queryPublicDesignSlidesRest,
  queryPublicGuestHomeFeedRest,
  queryPublicImagesPageRest,
  queryPublicSimilarDesignsRest,
  type PostgrestRuntimeEnv,
} from "./src/lib/supabase/postgrest";

const SLIDES_CACHE_NAME = "api-cache";
const SLIDES_CACHE_CONTROL =
  "public, max-age=60, s-maxage=60, stale-while-revalidate=300";
const PUBLIC_API_BROWSER_CACHE_CONTROL = "public, max-age=0";
const PUBLIC_API_CDN_CACHE_CONTROL =
  "public, max-age=60, stale-while-revalidate=300";
const PUBLIC_API_LONG_CDN_CACHE_CONTROL =
  "max-age=300, stale-while-revalidate=3600";
const SUPABASE_AUTH_COOKIE_RE = /(?:^|;\s*)sb-[^=;]*auth-token[^=]*=/;

const BASE_SECURITY_HEADERS: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function getRuntimeEnv(env: CloudflareEnv): PostgrestRuntimeEnv {
  return {
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    cloudinaryCloudName: env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  cacheControl: string,
  headOnly = false,
  cdnCacheControl?: string,
  cacheTag?: string,
): Response {
  const headers = new Headers(BASE_SECURITY_HEADERS);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", cacheControl);
  if (cdnCacheControl) {
    headers.set("Cloudflare-CDN-Cache-Control", cdnCacheControl);
  }
  if (cacheTag) {
    headers.set("Cache-Tag", cacheTag);
  }
  return new Response(headOnly ? null : JSON.stringify(body), {
    status,
    headers,
  });
}

const SIMILAR_PATH_RE = /^\/api\/images\/([^/]+)\/similar\/?$/;

export class PublicApi extends WorkerEntrypoint<CloudflareEnv> {
  override async fetch(request: Request): Promise<Response> {
    const method = request.method.toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      return jsonResponse({ error: "Method not allowed." }, 405, "no-store");
    }

    const headOnly = method === "HEAD";
    const url = new URL(request.url);
    const pathname = url.pathname;
    const runtimeEnv = getRuntimeEnv(this.env);

    if (pathname === "/api/images" || pathname === "/api/images/") {
      const rawCategory =
        url.searchParams.get("category")?.trim().toLowerCase() ?? "";
      if (rawCategory && !isValidCategorySlug(rawCategory)) {
        return jsonResponse(
          { error: "Invalid category slug." },
          400,
          "no-store",
          headOnly,
        );
      }
      const limitParam = url.searchParams.get("limit");
      let parsedLimit = 20;
      if (limitParam !== null && limitParam.trim() !== "") {
        const n = Number(limitParam);
        if (!Number.isInteger(n) || n < 1) {
          return jsonResponse(
            { error: "Invalid limit parameter." },
            400,
            "no-store",
            headOnly,
          );
        }
        parsedLimit = n;
      }
      const offsetParam = url.searchParams.get("offset");
      let parsedOffset: number | undefined;
      if (offsetParam !== null && offsetParam.trim() !== "") {
        const n = Number(offsetParam);
        if (!Number.isInteger(n) || n < 0 || n > 10000) {
          return jsonResponse(
            { error: "Invalid offset parameter." },
            400,
            "no-store",
            headOnly,
          );
        }
        parsedOffset = n;
      }
      const result = await queryPublicImagesPageRest(
        {
          limit: parsedLimit,
          cursor: url.searchParams.get("cursor"),
          offset: parsedOffset,
          categorySlug: rawCategory || null,
          q: url.searchParams.get("q"),
        },
        runtimeEnv,
      );

      if (!result.ok) {
        return jsonResponse(
          { error: result.error },
          result.status,
          "no-store",
          headOnly,
        );
      }

      return jsonResponse(
        {
          items: result.items,
          nextCursor: result.nextCursor,
          hasMore: result.hasMore,
        },
        200,
        result.isSearch ? "no-store" : PUBLIC_API_BROWSER_CACHE_CONTROL,
        headOnly,
        result.isSearch ? undefined : PUBLIC_API_CDN_CACHE_CONTROL,
        result.isSearch ? undefined : "api,api-images",
      );
    }

    const similarMatch = pathname.match(SIMILAR_PATH_RE);
    if (similarMatch) {
      let designId: string;
      try {
        designId = decodeURIComponent(similarMatch[1]);
      } catch {
        return jsonResponse(
          { error: "Invalid design ID." },
          400,
          "no-store",
          headOnly,
        );
      }
      const limitParam = url.searchParams.get("limit");
      let parsedLimit = 16;
      if (limitParam !== null && limitParam.trim() !== "") {
        const n = Number(limitParam);
        if (!Number.isInteger(n) || n < 1) {
          return jsonResponse(
            { error: "Invalid limit parameter." },
            400,
            "no-store",
            headOnly,
          );
        }
        parsedLimit = Math.min(20, n);
      }
      const result = await queryPublicSimilarDesignsRest(
        designId,
        parsedLimit,
        runtimeEnv,
      );

      if (!result.ok) {
        return jsonResponse(
          { error: result.error },
          result.status,
          "no-store",
          headOnly,
        );
      }

      return jsonResponse(
        { items: result.items, hasMore: result.hasMore },
        200,
        PUBLIC_API_BROWSER_CACHE_CONTROL,
        headOnly,
        PUBLIC_API_LONG_CDN_CACHE_CONTROL,
        "api,api-similar",
      );
    }

    return jsonResponse({ error: "Not found." }, 404, "no-store", headOnly);
  }

  async purge(tags: string[] = ["api"]): Promise<void> {
    await this.ctx.cache?.purge({ tags });
  }
}

// Public pages only: they render the same HTML for every visitor.
const CACHEABLE_PAGE_RE =
  /^\/(?:$|contact$|privacy$|terms$|category\/[a-z0-9-]+$|design\/[0-9a-fA-F-]{36}$)/;

export class CachedPages extends WorkerEntrypoint<CloudflareEnv> {
  override async fetch(request: Request): Promise<Response> {
    const res: Response = await openNextHandler.fetch(request, this.env, this.ctx);
    const headers = new Headers(res.headers);
    const cacheable =
      res.status === 200 &&
      headers.get("x-opennext-cache") !== "STALE" &&
      !headers.has("set-cookie") &&
      headers.get("vary")?.trim() !== "*";
    headers.set(
      "Cache-Control",
      cacheable ? "public, max-age=0, must-revalidate" : "no-store",
    );
    // max-age (not s-maxage) so stale-while-revalidate works in Workers Cache.
    headers.set(
      "Cloudflare-CDN-Cache-Control",
      cacheable ? "max-age=300, stale-while-revalidate=86400" : "no-store",
    );
    const { pathname } = new URL(request.url);
    const designId = pathname.match(/^\/design\/([^/]+)$/)?.[1]?.toLowerCase();
    headers.set("Cache-Tag", designId ? `pages,design-${designId}` : "pages");
    return new Response(res.body, { status: res.status, headers });
  }

  async purge(tags: string[]): Promise<void> {
    await this.ctx.cache?.purge({ tags });
  }
}

export default {
  async fetch(
    request: Request,
    env: CloudflareEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const method = request.method.toUpperCase();
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith("/__internal/")) {
      return jsonResponse(
        { error: "Not found." },
        404,
        "no-store",
        method === "HEAD",
      );
    }

    if (method === "GET" || method === "HEAD") {
      const headOnly = method === "HEAD";

      if (pathname.startsWith("/_next/static/") && env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        if (assetRes.status !== 404) {
          return assetRes;
        }
        if (assetRes.body) {
          ctx.waitUntil(assetRes.body.cancel().catch(() => {}));
        }
        return new Response(headOnly ? null : "Not Found", {
          status: 404,
          headers: {
            ...BASE_SECURITY_HEADERS,
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }

      if (pathname === "/api/health" || pathname === "/api/health/") {
        const result = await pingDatabaseRest(getRuntimeEnv(env));
        if (!result.ok) {
          return jsonResponse(
            {
              ok: false,
              status: "degraded",
              error: result.message ?? "Database check failed",
              timestamp: new Date().toISOString(),
            },
            result.status,
            "no-store",
            headOnly,
          );
        }
        return jsonResponse(
          {
            ok: true,
            status: "healthy",
            timestamp: new Date().toISOString(),
          },
          200,
          "no-store",
          headOnly,
        );
      }

      if (
        pathname === "/api/images" ||
        pathname === "/api/images/" ||
        SIMILAR_PATH_RE.test(pathname)
      ) {
        // Strip auth/cookie headers so Cloudflare Workers Cache does not force BYPASS.
        const sanitizedHeaders = new Headers(request.headers);
        sanitizedHeaders.delete("cookie");
        sanitizedHeaders.delete("authorization");
        const sanitizedRequest = new Request(request.url, {
          method,
          headers: sanitizedHeaders,
        });
        return ctx.exports.PublicApi.fetch(sanitizedRequest);
      }

      const slidesMatch = pathname.match(/^\/api\/images\/([^/]+)\/slides\/?$/);
      if (slidesMatch) {
        let designId: string;
        try {
          designId = decodeURIComponent(slidesMatch[1]).trim();
        } catch {
          return jsonResponse(
            { error: "Invalid design ID." },
            400,
            "no-store",
            headOnly,
          );
        }
        if (!isValidUuid(designId)) {
          return jsonResponse(
            { error: "Invalid design ID." },
            400,
            "no-store",
            headOnly,
          );
        }

        const normalizedId = designId.toLowerCase();
        const cacheKey = new Request(
          `https://cache.local/api/images/${encodeURIComponent(normalizedId)}/slides`,
          { method: "GET" },
        );

        let cache: Cache | null = null;
        try {
          cache = await caches.open(SLIDES_CACHE_NAME);
          const cached = await cache.match(cacheKey);
          if (cached && cached.status === 200) {
            const headers = new Headers(BASE_SECURITY_HEADERS);
            headers.set("Content-Type", "application/json; charset=utf-8");
            headers.set("Cache-Control", SLIDES_CACHE_CONTROL);
            if (headOnly) {
              if (cached.body) {
                ctx.waitUntil(cached.body.cancel().catch(() => {}));
              }
              return new Response(null, { status: 200, headers });
            }
            return new Response(cached.body, { status: 200, headers });
          }
          if (cached?.body) {
            ctx.waitUntil(cached.body.cancel().catch(() => {}));
          }
        } catch {
          cache = null;
        }

        const result = await queryPublicDesignSlidesRest(
          normalizedId,
          getRuntimeEnv(env),
        );

        if (!result.ok) {
          return jsonResponse(
            { error: result.error },
            result.status,
            "no-store",
            headOnly,
          );
        }

        const payload = JSON.stringify({ slides: result.slides });
        const headers = new Headers(BASE_SECURITY_HEADERS);
        headers.set("Content-Type", "application/json; charset=utf-8");
        headers.set("Cache-Control", SLIDES_CACHE_CONTROL);

        if (cache) {
          const cacheResponse = new Response(payload, {
            status: 200,
            headers: new Headers(headers),
          });
          ctx.waitUntil(cache.put(cacheKey, cacheResponse).catch(() => {}));
        }

        return new Response(headOnly ? null : payload, {
          status: 200,
          headers,
        });
      }

      const onlyRscQuery = [...url.searchParams.keys()].every((k) => k === "_rsc");
      const cookieHeader = request.headers.get("cookie") ?? "";
      const isDraftMode =
        cookieHeader.includes("__prerender_bypass") ||
        cookieHeader.includes("__next_preview_data");

      if (
        CACHEABLE_PAGE_RE.test(pathname) &&
        onlyRscQuery &&
        !isDraftMode &&
        !request.headers.has("x-prerender-revalidate") &&
        !request.headers.has("next-action")
      ) {
        const headers = new Headers(request.headers);
        headers.delete("cookie");
        headers.delete("authorization");
        headers.delete("cache-control");
        headers.delete("pragma");
        // Collapse client navigation "came from" variants into one cached RSC entry.
        if (
          headers.get("rsc") === "1" &&
          !headers.has("next-router-prefetch") &&
          !headers.has("next-router-segment-prefetch")
        ) {
          headers.delete("next-router-state-tree");
          headers.delete("next-url");
          url.search = "?_rsc";
        }
        return ctx.exports.CachedPages.fetch(
          new Request(url, { method, headers, redirect: "manual" }),
        );
      }
    }

    if (
      method === "POST" &&
      (pathname === "/api/images" || pathname === "/api/images/")
    ) {
      const rawBody = await request.text();
      let parsedBody: {
        mode?: unknown;
        personal?: unknown;
        exclude?: unknown;
        limit?: unknown;
      } | null = null;
      try {
        parsedBody = JSON.parse(rawBody) as {
          mode?: unknown;
          personal?: unknown;
          exclude?: unknown;
          limit?: unknown;
        };
      } catch {
        return jsonResponse({ error: "Invalid JSON body." }, 400, "no-store");
      }

      const cookieHeader = request.headers.get("cookie") ?? "";
      const hasAuthCookie = SUPABASE_AUTH_COOKIE_RE.test(cookieHeader);
      const wantPersonal = parsedBody?.personal === true && hasAuthCookie;

      if (
        parsedBody &&
        typeof parsedBody === "object" &&
        parsedBody.mode === "home" &&
        !wantPersonal
      ) {
        let limit = 20;
        if (parsedBody.limit !== undefined && parsedBody.limit !== null) {
          const n = Number(parsedBody.limit);
          if (!Number.isInteger(n) || n < 1) {
            return jsonResponse(
              { error: "Invalid limit parameter." },
              400,
              "no-store",
            );
          }
          limit = Math.min(40, n);
        }

        const excludeSet = new Set<string>();
        if (Array.isArray(parsedBody.exclude)) {
          for (const rawId of parsedBody.exclude) {
            if (typeof rawId === "string" && isValidUuid(rawId)) {
              excludeSet.add(rawId.trim().toLowerCase());
              if (excludeSet.size >= 2000) break;
            }
          }
        }

        try {
          const result = await queryPublicGuestHomeFeedRest(
            { excludeIds: Array.from(excludeSet), limit },
            getRuntimeEnv(env),
          );
          if (result.ok) {
            return jsonResponse(
              { items: result.items, hasMore: result.hasMore },
              200,
              "no-store",
            );
          }
        } catch {
          // Fall through to OpenNext handler if direct guest RPC fetch fails.
        }
      }

      const replayRequest = new Request(request.url, {
        method,
        headers: request.headers,
        body: rawBody,
      });
      return openNextHandler.fetch(replayRequest, env, ctx);
    }

    const postSimilarMatch =
      method === "POST" ? pathname.match(SIMILAR_PATH_RE) : null;
    if (postSimilarMatch) {
      let designId: string;
      try {
        designId = decodeURIComponent(postSimilarMatch[1]).trim();
      } catch {
        return jsonResponse({ error: "Invalid design ID." }, 400, "no-store");
      }
      if (!isValidUuid(designId)) {
        return jsonResponse({ error: "Invalid design ID." }, 400, "no-store");
      }

      let parsedBody: { exclude?: unknown; limit?: unknown } = {};
      try {
        parsedBody = (await request.json()) as {
          exclude?: unknown;
          limit?: unknown;
        };
      } catch {
        return jsonResponse({ error: "Invalid JSON body." }, 400, "no-store");
      }

      let limit = 16;
      if (parsedBody?.limit !== undefined && parsedBody?.limit !== null) {
        const n = Number(parsedBody.limit);
        if (!Number.isInteger(n) || n < 1) {
          return jsonResponse(
            { error: "Invalid limit parameter." },
            400,
            "no-store",
          );
        }
        limit = Math.min(20, n);
      }

      const excludeIds: string[] = [];
      if (Array.isArray(parsedBody?.exclude)) {
        for (const rawId of parsedBody.exclude) {
          if (typeof rawId === "string" && isValidUuid(rawId)) {
            excludeIds.push(rawId.trim().toLowerCase());
            if (excludeIds.length >= 500) break;
          }
        }
      }

      const result = await queryPublicSimilarDesignsRest(
        designId,
        limit,
        getRuntimeEnv(env),
        excludeIds,
      );
      if (!result.ok) {
        return jsonResponse({ error: result.error }, result.status, "no-store");
      }
      return jsonResponse(
        { items: result.items, hasMore: result.hasMore },
        200,
        "no-store",
      );
    }

    return openNextHandler.fetch(request, env, ctx);
  },
};
