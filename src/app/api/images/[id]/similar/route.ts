import { NextResponse, type NextRequest } from "next/server";
import { isValidUuid } from "@/lib/admin-helpers";
import {
  DEFAULT_SIMILAR_LIMIT,
  MAX_SIMILAR_LIMIT,
  getSimilarDesigns,
} from "@/lib/feed";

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
    const items = await getSimilarDesigns(trimmedId, limit);
    if (items === null) {
      return NextResponse.json(
        { error: "Design not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { items },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (error) {
    console.error("Failed to load similar designs:", error);
    return NextResponse.json(
      { error: "Could not load similar designs." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
