import { NextResponse } from "next/server";
import {
  CloudinaryConfigError,
  createSignedUploadPayload,
} from "@/lib/cloudinary.server";
import { requireAdminRoute } from "@/lib/supabase/server";

export async function POST() {
  const guard = await requireAdminRoute();
  if (!guard.ok) {
    return guard.response;
  }

  try {
    const payload = await createSignedUploadPayload();
    return NextResponse.json(payload, {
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

    console.error("Failed to sign Cloudinary upload:", error);
    return NextResponse.json(
      { error: "Failed to generate Cloudinary upload signature." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
