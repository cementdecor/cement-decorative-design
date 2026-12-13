import { NextResponse, type NextRequest } from "next/server";
import { isValidCategorySlug } from "@/lib/admin-helpers";
import {
  DEFAULT_FEED_LIMIT,
  FeedCursorError,
  MAX_FEED_LIMIT,
  getFeedPage,
} from "@/lib/feed";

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

  const rawCursor = searchParams.get("cursor")?.trim() || null;
  const rawQuery = searchParams.get("q") ?? "";

  try {
    const page = await getFeedPage({
      categorySlug: rawCategory || undefined,
      query: rawQuery || undefined,
      cursor: rawCursor,
      limit,
    });

    const cacheHeader = rawQuery.trim()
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
