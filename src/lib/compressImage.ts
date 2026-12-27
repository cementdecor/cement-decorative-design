export interface CompressedImageResult {
  file: File;
  width: number;
  height: number;
}

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

const DEFAULT_MAX_DIMENSION = 2560;
const DEFAULT_QUALITY = 0.9;

function loadImageFallback(
  file: Blob
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image file."));
    };

    img.src = objectUrl;
  });
}

async function decodeImageSource(file: Blob) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx: CanvasRenderingContext2D, w: number, h: number) =>
          ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement if createImageBitmap fails on a browser codec.
    }
  }
  return loadImageFallback(file);
}

/**
 * Resizes an image on the client to at most 2560px on its longest side (configurable via
 * `options`) and encodes as WebP (q=0.90). Falls back to JPEG if the browser (e.g. Safari/iOS)
 * does not support WebP canvas encoding so huge uncompressed PNGs are never uploaded.
 * Redrawing through canvas also strips EXIF/GPS metadata.
 */
export async function compressImage(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("compressImage can only run in a browser environment.");
  }

  if (!file || !file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("Please select a valid raster image (JPG, PNG, or WebP).");
  }

  const maxDimension = Math.max(
    1,
    Math.round(options.maxDimension ?? DEFAULT_MAX_DIMENSION)
  );
  const quality = Math.min(1, Math.max(0.1, options.quality ?? DEFAULT_QUALITY));

  const decoded = await decodeImageSource(file);

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Image has invalid dimensions.");
    }

    const longestSide = Math.max(decoded.width, decoded.height);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.draw(ctx, width, height);

    let blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/webp", quality);
    });

    // Safari / iOS may silently return image/png or null when asked for image/webp.
    if (!blob || blob.type !== "image/webp") {
      // Fill with white before JPEG encoding so transparent PNGs do not turn black.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      decoded.draw(ctx, width, height);
      blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", quality);
      });
    }

    if (!blob) {
      throw new Error("Failed to encode compressed image.");
    }

    const mimeType =
      blob.type === "image/jpeg" || blob.type === "image/png" || blob.type === "image/webp"
        ? blob.type
        : "image/jpeg";
    const ext =
      mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp";
    const baseName = file.name ? file.name.replace(/\.[^.]+$/, "") : "design";
    const compressedFile = new File([blob], `${baseName}.${ext}`, {
      type: mimeType,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      width,
      height,
    };
  } finally {
    decoded.cleanup();
  }
}
