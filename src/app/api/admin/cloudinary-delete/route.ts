import { NextResponse, type NextRequest } from "next/server";
import { isStudioCloudinaryPublicId } from "@/lib/cloudinary";
import {
  CloudinaryConfigError,
  deleteCloudinaryImage,
} from "@/lib/cloudinary.server";
import { requireAdminRoute } from "@/lib/supabase/server";

export async function DELETE(request: NextRequest) {
  const guard = await requireAdminRoute();
  if (!guard.ok) {
    return guard.response;
  }

  const body = (await request.json().catch(() => null)) as {
    publicId?: unknown;
  } | null;
  let publicId: string | null =
    body && typeof body.publicId === "string" ? body.publicId : null;

  if (!publicId) {
    publicId = request.nextUrl.searchParams.get("publicId");
  }

  if (!publicId || !isStudioCloudinaryPublicId(publicId)) {
    return NextResponse.json(
      { error: "Valid publicId inside cement-designs/ is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const outcome = await deleteCloudinaryImage(publicId);
    return NextResponse.json(outcome, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof CloudinaryConfigError) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    console.error("Failed to delete Cloudinary image:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete Cloudinary image.",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
