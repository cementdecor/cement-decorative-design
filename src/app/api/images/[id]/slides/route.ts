import { NextResponse, type NextRequest } from "next/server";
import { isValidUuid } from "@/lib/admin-helpers";
import { getDesignSlides } from "@/lib/feed";

export async function GET(
  _request: NextRequest,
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

  try {
    const slides = await getDesignSlides(trimmedId);
    if (slides.length === 0) {
      return NextResponse.json(
        { error: "Design not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { slides },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    console.error("Failed to load design slides:", error);
    return NextResponse.json(
      { error: "Could not load design slides." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
