import { NextResponse, type NextRequest } from "next/server";
import { isValidUuid } from "@/lib/admin-helpers";
import {
  DEFAULT_SIMILAR_LIMIT,
  MAX_SIMILAR_EXCLUDE_IDS,
  MAX_SIMILAR_LIMIT,
  getSimilarDesigns,
} from "@/lib/feed";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const trimmedId = id.trim();

  if (!isValidUuid(trimmedId)) {
    return NextResponse.json(
      { error: "Invalid design ID." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawLimit = request.nextUrl.searchParams.get("limit");
  let limit = DEFAULT_SIMILAR_LIMIT;
  if (rawLimit !== null && rawLimit.trim() !== "") {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return NextResponse.json(
        { error: "Invalid limit parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    limit = Math.min(MAX_SIMILAR_LIMIT, parsed);
  }

  try {
    const batch = await getSimilarDesigns(trimmedId, { limit });
    if (batch === null) {
      return NextResponse.json(
        { error: "Design not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(batch, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Failed to load similar designs:", error);
    return NextResponse.json(
      { error: "Could not load similar designs." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

interface SimilarPostBody {
  exclude?: unknown;
  limit?: unknown;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const trimmedId = id.trim();

  if (!isValidUuid(trimmedId)) {
    return NextResponse.json(
      { error: "Invalid design ID." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: SimilarPostBody = {};
  try {
    body = (await request.json()) as SimilarPostBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let limit = DEFAULT_SIMILAR_LIMIT;
  if (body.limit !== undefined && body.limit !== null) {
    const parsed = Number(body.limit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return NextResponse.json(
        { error: "Invalid limit parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    limit = Math.min(MAX_SIMILAR_LIMIT, parsed);
  }

  const excludeIds: string[] = [];
  if (Array.isArray(body.exclude)) {
    for (const rawId of body.exclude) {
      if (isValidUuid(rawId)) {
        excludeIds.push(rawId.trim());
        if (excludeIds.length >= MAX_SIMILAR_EXCLUDE_IDS) break;
      }
    }
  }

  try {
    const batch = await getSimilarDesigns(trimmedId, { limit, excludeIds });
    if (batch === null) {
      return NextResponse.json(
        { error: "Design not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(batch, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Failed to load more similar designs:", error);
    return NextResponse.json(
      { error: "Could not load similar designs." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
