import { NextResponse, type NextRequest } from "next/server";
import { isValidCategorySlug, isValidUuid } from "@/lib/admin-helpers";
import {
  DEFAULT_FEED_LIMIT,
  FeedCursorError,
  MAX_FEED_LIMIT,
  MAX_HOME_EXCLUDE_IDS,
  getFeedPage,
  getHomeFeedPage,
  getPersonalizedHomeFeedPage,
  type SimpleFeedBatch,
} from "@/lib/feed";
import { createClient } from "@/lib/supabase/server";

const PERSONAL_FEED_TIMEOUT_MS = 2500;

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const rawCategory = searchParams.get("category")?.trim().toLowerCase() ?? "";
  if (rawCategory && !isValidCategorySlug(rawCategory)) {
    return NextResponse.json(
      { error: "Invalid category slug." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawLimit = searchParams.get("limit");
  let limit = DEFAULT_FEED_LIMIT;
  if (rawLimit !== null && rawLimit.trim() !== "") {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return NextResponse.json(
        { error: "Invalid limit parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    limit = Math.min(MAX_FEED_LIMIT, parsed);
  }

  const rawOffset = searchParams.get("offset");
  let offset: number | undefined;
  if (rawOffset !== null && rawOffset.trim() !== "") {
    const parsed = Number(rawOffset);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
      return NextResponse.json(
        { error: "Invalid offset parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    offset = parsed;
  }

  const rawCursor = searchParams.get("cursor")?.trim() || null;
  const rawQuery = searchParams.get("q") ?? "";

  try {
    const page = await getFeedPage({
      categorySlug: rawCategory || undefined,
      query: rawQuery || undefined,
      cursor: rawCursor,
      offset,
      limit,
    });

    const cacheHeader = rawQuery
      ? "no-store"
      : "public, max-age=0, s-maxage=15, stale-while-revalidate=30";

    return NextResponse.json(page, {
      status: 200,
      headers: { "Cache-Control": cacheHeader },
    });
  } catch (error) {
    if (error instanceof FeedCursorError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    console.error("Failed to load gallery feed:", error);
    return NextResponse.json(
      { error: "Could not load designs." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

interface HomeFeedPostBody {
  mode?: unknown;
  personal?: unknown;
  exclude?: unknown;
  limit?: unknown;
}

export async function POST(request: NextRequest) {
  let body: HomeFeedPostBody;
  try {
    body = (await request.json()) as HomeFeedPostBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!body || typeof body !== "object" || body.mode !== "home") {
    return NextResponse.json(
      { error: "Unsupported feed mode." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let limit = DEFAULT_FEED_LIMIT;
  if (body.limit !== undefined && body.limit !== null) {
    const parsed = Number(body.limit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return NextResponse.json(
        { error: "Invalid limit parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    limit = Math.min(MAX_FEED_LIMIT, parsed);
  }

  const excludeIds: string[] = [];
  if (Array.isArray(body.exclude)) {
    for (const rawId of body.exclude) {
      if (isValidUuid(rawId)) {
        excludeIds.push(rawId.trim());
        if (excludeIds.length >= MAX_HOME_EXCLUDE_IDS) break;
      }
    }
  }

  const wantPersonal = body.personal === true;

  try {
    if (
      wantPersonal &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const personalPromise = (async (): Promise<SimpleFeedBatch | null> => {
          try {
            const supabase = await createClient();
            const { data: claimsData, error: claimsError } =
              await supabase.auth.getClaims();
            const userId =
              !claimsError && typeof claimsData?.claims?.sub === "string"
                ? claimsData.claims.sub
                : null;
            if (!userId || !isValidUuid(userId)) {
              return null;
            }
            return await getPersonalizedHomeFeedPage(userId, supabase, {
              excludeIds,
              limit,
            });
          } catch (personalErr) {
            console.warn(
              "Personalized home feed failed, falling back to guest order:",
              personalErr instanceof Error ? personalErr.message : personalErr
            );
            return null;
          }
        })();

        const timeoutPromise = new Promise<"timeout">((resolve) => {
          timeoutId = setTimeout(
            () => resolve("timeout"),
            PERSONAL_FEED_TIMEOUT_MS
          );
        });

        const outcome = await Promise.race([personalPromise, timeoutPromise]);
        if (outcome !== "timeout" && outcome !== null) {
          return NextResponse.json(outcome, {
            status: 200,
            headers: { "Cache-Control": "private, no-store" },
          });
        }
        if (outcome === "timeout") {
          console.warn(
            `Personalized home feed exceeded ${PERSONAL_FEED_TIMEOUT_MS}ms, falling back to guest order.`
          );
        }
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
      }
    }

    const batch = await getHomeFeedPage({ excludeIds, limit });
    return NextResponse.json(batch, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Failed to load home feed batch:", error);
    return NextResponse.json(
      { error: "Could not load designs." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
