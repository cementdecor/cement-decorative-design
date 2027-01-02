export const CLOUDINARY_UPLOAD_FOLDER = "cement-designs";

export const CLOUDINARY_PRESETS = {
  feedThumb: "w_480,c_limit,f_auto,q_auto:eco",
  detail: "w_960,c_limit,f_auto,q_auto:good",
  hd: "w_1600,c_limit,f_auto,q_auto:best",
  og: "w_1200,c_limit,f_jpg,q_auto",
} as const;

const CLOUD_NAME_PATTERN = /^[a-z0-9_-]+$/i;
const PUBLIC_ID_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/;

export function getCloudinaryCloudName(): string {
  return (process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? "").trim();
}

export function isCloudinaryConfigured(): boolean {
  const cloudName = getCloudinaryCloudName();
  return cloudName.length > 0 && CLOUD_NAME_PATTERN.test(cloudName);
}

export function isValidCloudinaryPublicId(publicId: string): boolean {
  if (typeof publicId !== "string") return false;
  const trimmed = publicId.trim();
  if (!trimmed || trimmed.length > 255) return false;
  if (trimmed.includes("..")) return false;
  return PUBLIC_ID_PATTERN.test(trimmed);
}

export function isStudioCloudinaryPublicId(publicId: string): boolean {
  if (!isValidCloudinaryPublicId(publicId)) return false;
  return publicId.trim().startsWith(`${CLOUDINARY_UPLOAD_FOLDER}/`);
}

function buildCloudinaryUrl(publicId: string, transformation: string): string {
  const cloudName = getCloudinaryCloudName();
  if (!cloudName || !CLOUD_NAME_PATTERN.test(cloudName)) {
    throw new Error("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME is not configured.");
  }

  const trimmedId = publicId.trim();
  if (!isValidCloudinaryPublicId(trimmedId)) {
    throw new Error("Invalid Cloudinary public_id.");
  }

  const encodedId = trimmedId
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${transformation}/${encodedId}`;
}

/** Feed thumbnail (~30–50 KB WebP/AVIF). */
export function getFeedThumbUrl(publicId: string): string {
  return buildCloudinaryUrl(publicId, CLOUDINARY_PRESETS.feedThumb);
}

/** Design page stage image (single crisp 960px fetch). */
export function getDetailUrl(publicId: string): string {
  return buildCloudinaryUrl(publicId, CLOUDINARY_PRESETS.detail);
}

/** High-resolution fullscreen lightbox / zoom image. */
export function getHdUrl(publicId: string): string {
  return buildCloudinaryUrl(publicId, CLOUDINARY_PRESETS.hd);
}

/** OpenGraph / WhatsApp share preview image (forced JPEG). */
export function getOgImageUrl(publicId: string): string {
  return buildCloudinaryUrl(publicId, CLOUDINARY_PRESETS.og);
}
