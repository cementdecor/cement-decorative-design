// @ts-expect-error `.open-next/worker.js` is generated during `opennextjs-cloudflare build`.
import openNextHandler from "./.open-next/worker.js";
import {
  pingDatabaseRest,
  queryPublicImagesPageRest,
  queryPublicSimilarDesignsRest,
  type PostgrestRuntimeEnv,
} from "./src/lib/supabase/postgrest";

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
        const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 20;
        const result = await queryPublicImagesPageRest(
          {
            limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
            cursor: url.searchParams.get("cursor"),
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
          },
          200,
          cacheControl,
          headOnly,
        );
      }

      const similarMatch = pathname.match(/^\/api\/images\/([^/]+)\/similar\/?$/);
      if (similarMatch) {
        const designId = decodeURIComponent(similarMatch[1]);
        const result = await queryPublicSimilarDesignsRest(
          designId,
          16,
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
          { items: result.items },
          200,
          "public, max-age=0, s-maxage=60, stale-while-revalidate=120",
          headOnly,
        );
      }
    }

    return openNextHandler.fetch(request, env, ctx);
  },
};
