import {
  CLOUDINARY_UPLOAD_FOLDER,
  getCloudinaryCloudName,
  isStudioCloudinaryPublicId,
} from "./cloudinary";

const RESERVED_UNSIGNED_PARAMS = new Set([
  "file",
  "cloud_name",
  "resource_type",
  "api_key",
  "signature",
]);

export class CloudinaryConfigError extends Error {
  constructor(message = "Cloudinary server credentials are not configured.") {
    super(message);
    this.name = "CloudinaryConfigError";
  }
}

export interface SignedCloudinaryUpload {
  cloudName: string;
  apiKey: string;
  folder: string;
  allowedFormats: string;
  timestamp: number;
  signature: string;
}

const ALLOWED_UPLOAD_FORMATS = "webp,jpg,jpeg,png";

export interface CloudinaryDeleteResult {
  ok: true;
  result: "ok" | "not found";
}

function getCloudinaryServerConfig() {
  const cloudName = getCloudinaryCloudName();
  const apiKey = (process.env.CLOUDINARY_API_KEY ?? "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET ?? "").trim();

  if (!cloudName || !apiKey || !apiSecret) {
    throw new CloudinaryConfigError();
  }

  return { cloudName, apiKey, apiSecret };
}

/**
 * Generates a Cloudinary SHA-256 signature using Web Crypto (Workers & Node compatible).
 * Format: sorted `k=v` joined by `&`, immediately followed by `apiSecret` with no separator.
 */
export async function signCloudinaryParams(
  params: Record<string, string | number | boolean | null | undefined>,
  apiSecret: string
): Promise<string> {
  const entries = Object.entries(params)
    .filter(
      ([key, value]) =>
        !RESERVED_UNSIGNED_PARAMS.has(key) &&
        value !== undefined &&
        value !== null &&
        value !== ""
    )
    .sort(([a], [b]) => a.localeCompare(b));

  const serialized = entries
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("&");

  const payload = `${serialized}${apiSecret}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload)
  );

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Signs a server-controlled upload payload locked to `cement-designs/`.
 */
export async function createSignedUploadPayload(): Promise<SignedCloudinaryUpload> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryServerConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = CLOUDINARY_UPLOAD_FOLDER;
  const allowedFormats = ALLOWED_UPLOAD_FORMATS;

  const signature = await signCloudinaryParams(
    { allowed_formats: allowedFormats, folder, timestamp },
    apiSecret
  );

  return {
    cloudName,
    apiKey,
    folder,
    allowedFormats,
    timestamp,
    signature,
  };
}

/**
 * Deletes a Cloudinary asset under `cement-designs/` and invalidates CDN caches.
 */
export async function deleteCloudinaryImage(
  publicId: string
): Promise<CloudinaryDeleteResult> {
  const trimmedId = publicId.trim();
  if (!isStudioCloudinaryPublicId(trimmedId)) {
    throw new Error(
      `Invalid publicId: must be inside "${CLOUDINARY_UPLOAD_FOLDER}/".`
    );
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryServerConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await signCloudinaryParams(
    {
      invalidate: "true",
      public_id: trimmedId,
      timestamp,
    },
    apiSecret
  );

  const body = new URLSearchParams({
    public_id: trimmedId,
    timestamp: String(timestamp),
    invalidate: "true",
    api_key: apiKey,
    signature,
  });

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    }
  );

  let data: { result?: string; error?: { message?: string } } = {};
  try {
    data = (await response.json()) as {
      result?: string;
      error?: { message?: string };
    };
  } catch {
    throw new Error(`Cloudinary destroy returned unreadable response (${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Cloudinary destroy failed (${response.status}).`
    );
  }

  if (data.result === "ok" || data.result === "not found") {
    return { ok: true, result: data.result };
  }

  throw new Error(
    data.error?.message || `Unexpected Cloudinary destroy result: ${String(data.result)}`
  );
}
