// @ts-expect-error `.open-next/worker.js` is generated during `opennextjs-cloudflare build`.
import openNextHandler from "./.open-next/worker.js";
import {
  isValidUuid,
  pingDatabaseRest,
  queryPublicDesignSlidesRest,
  queryPublicImagesPageRest,
  queryPublicSimilarDesignsRest,
  type PostgrestRuntimeEnv,
} from "./src/lib/supabase/postgrest";

const SLIDES_CACHE_NAME = "api-cache";
const SLIDES_CACHE_CONTROL =
  "public, max-age=60, s-maxage=60, stale-while-revalidate=300";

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
): Response {
  const headers = new Headers(BASE_SECURITY_HEADERS);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", cacheControl);
  return new Response(headOnly ? null : JSON.stringify(body), {
    status,
    headers,
  });
}

export default {
  async fetch(
    request: Request,
    env: CloudflareEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const method = request.method.toUpperCase();
    if (method === "GET" || method === "HEAD") {
      const url = new URL(request.url);
      const pathname = url.pathname;
      const headOnly = method === "HEAD";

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

      if (pathname === "/api/images" || pathname === "/api/images/") {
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
            categorySlug: url.searchParams.get("category"),
            q: url.searchParams.get("q"),
          },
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

        const cacheControl = result.isSearch
          ? "no-store"
          : "public, max-age=0, s-maxage=15, stale-while-revalidate=30";

        return jsonResponse(
          {
            items: result.items,
            nextCursor: result.nextCursor,
            hasMore: result.hasMore,
          },
          200,
          cacheControl,
          headOnly,
        );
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

      const similarMatch = pathname.match(/^\/api\/images\/([^/]+)\/similar\/?$/);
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

        return jsonResponse(
          { items: result.items, hasMore: result.hasMore },
          200,
          "no-store",
          headOnly,
        );
      }
    }

    return openNextHandler.fetch(request, env, ctx);
  },
};
