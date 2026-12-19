"use client";

import { isStudioCloudinaryPublicId } from "./cloudinary";
import { compressImage } from "./compressImage";

export type UploadStage = "compressing" | "signing" | "uploading";

export interface CloudinaryUploadOutcome {
  publicId: string;
  width: number;
  height: number;
  bytes: number;
}

interface SignResponseBody {
  cloudName?: string;
  apiKey?: string;
  folder?: string;
  allowedFormats?: string;
  timestamp?: number;
  signature?: string;
  error?: string;
}

interface CloudinaryUploadJson {
  public_id?: string;
  width?: number;
  height?: number;
  error?: { message?: string };
}

/**
 * Compresses a browser File to <=2000px WebP, requests an admin-signed upload token,
 * and uploads directly to Cloudinary under `cement-designs/`.
 */
export async function uploadImageToCloudinary(
  file: File,
  onStage?: (stage: UploadStage) => void
): Promise<CloudinaryUploadOutcome> {
  onStage?.("compressing");
  const compressed = await compressImage(file);

  onStage?.("signing");
  const signRes = await fetch("/api/admin/cloudinary-sign", {
    method: "POST",
  });
  const signData = (await signRes.json().catch(() => ({}))) as SignResponseBody;

  if (!signRes.ok) {
    throw new Error(
      signData.error ||
        (signRes.status === 401 || signRes.status === 403
          ? "Your admin session expired. Please sign in again."
          : "Could not authorize Cloudinary upload.")
    );
  }

  if (
    !signData.cloudName ||
    !signData.apiKey ||
    !signData.folder ||
    !signData.allowedFormats ||
    !signData.timestamp ||
    !signData.signature
  ) {
    throw new Error("Incomplete Cloudinary upload signature received.");
  }

  onStage?.("uploading");
  const formData = new FormData();
  formData.append("file", compressed.file);
  formData.append("api_key", signData.apiKey);
  formData.append("timestamp", String(signData.timestamp));
  formData.append("folder", signData.folder);
  formData.append("allowed_formats", signData.allowedFormats);
  formData.append("signature", signData.signature);

  const uploadRes = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signData.cloudName)}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  const uploadJson = (await uploadRes
    .json()
    .catch(() => ({}))) as CloudinaryUploadJson;

  if (!uploadRes.ok) {
    throw new Error(
      uploadJson.error?.message || "Cloudinary upload failed. Please try again."
    );
  }

  const publicId = String(uploadJson.public_id ?? "").trim();
  if (!isStudioCloudinaryPublicId(publicId)) {
    throw new Error("Uploaded image returned an invalid Cloudinary public_id.");
  }

  const width =
    typeof uploadJson.width === "number" && uploadJson.width > 0
      ? Math.round(uploadJson.width)
      : compressed.width;
  const height =
    typeof uploadJson.height === "number" && uploadJson.height > 0
      ? Math.round(uploadJson.height)
      : compressed.height;

  return {
    publicId,
    width,
    height,
    bytes: compressed.file.size,
  };
}

/**
 * Best-effort cleanup of an uploaded Cloudinary asset when a subsequent DB write fails.
 */
export async function cleanupCloudinaryUpload(publicId: string): Promise<void> {
  if (!isStudioCloudinaryPublicId(publicId)) return;
  try {
    await fetch("/api/admin/cloudinary-delete", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicId }),
    });
  } catch {
    // Non-fatal fallback; asset cleanup is best-effort on rollback.
  }
}
