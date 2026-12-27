"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ImagePlus, Loader2, Star, Upload } from "lucide-react";
import { createImageAction, type SlideUploadInput } from "@/app/admin/actions";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_SLIDES_PER_DESIGN,
  MAX_TITLE_LENGTH,
  normalizeTags,
} from "@/lib/admin-helpers";
import {
  cleanupCloudinaryUpload,
  uploadImageToCloudinary,
} from "@/lib/cloudinary.client";
import { DesignSlidesManager } from "./DesignSlidesManager";
import { TagSuggestionsChips } from "./TagSuggestionsChips";
import type { AdminCategory, AdminImage } from "./types";

interface UploadDesignCardProps {
  categories: AdminCategory[];
  existingImages: AdminImage[];
  cloudinaryConfigured: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

interface PendingUploadFile {
  key: string;
  file: File;
  previewUrl: string;
}

const MAX_CONCURRENT_UPLOADS = 2;

export function UploadDesignCard({
  categories,
  existingImages,
  cloudinaryConfigured,
  onSuccess,
  onError,
}: UploadDesignCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);
  const pendingRef = useRef<PendingUploadFile[]>([]);

  const [pendingFiles, setPendingFiles] = useState<PendingUploadFile[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [tagsText, setTagsText] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  pendingRef.current = pendingFiles;

  useEffect(() => {
    return () => {
      for (const item of pendingRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!categories.length) {
      setCategoryId("");
      return;
    }
    if (!categories.some((c) => c.id === categoryId)) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  const normalizedPreviewTags = useMemo(
    () => normalizeTags(tagsText),
    [tagsText]
  );
  const busy = progressLabel !== null;

  function appendFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);

    const incoming = Array.from(fileList);
    const remaining = MAX_SLIDES_PER_DESIGN - pendingFiles.length;
    if (remaining <= 0) {
      setLocalError(
        `Maximum ${MAX_SLIDES_PER_DESIGN} photos allowed per design.`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const accepted = incoming.slice(0, remaining);
    if (incoming.length > remaining) {
      setLocalError(
        `Only the first ${remaining} photo${remaining === 1 ? "" : "s"} were added (max ${MAX_SLIDES_PER_DESIGN} per design).`
      );
    }

    const nextItems: PendingUploadFile[] = accepted.map((file) => {
      seqRef.current += 1;
      return {
        key: `pending-${seqRef.current}`,
        file,
        previewUrl: URL.createObjectURL(file),
      };
    });

    setPendingFiles((prev) => [...prev, ...nextItems]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleReorder(nextKeys: string[]) {
    setPendingFiles((prev) => {
      const byKey = new Map(prev.map((item) => [item.key, item]));
      return nextKeys
        .map((key) => byKey.get(key))
        .filter((item): item is PendingUploadFile => Boolean(item));
    });
  }

  function handleRemove(key: string) {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.key !== key);
    });
  }

  function clearAllFiles() {
    for (const item of pendingFiles) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setPendingFiles([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);

    if (!cloudinaryConfigured) {
      const msg = "Cloudinary is not configured in environment variables.";
      setLocalError(msg);
      onError(msg);
      return;
    }

    if (pendingFiles.length === 0) {
      const msg = "Choose at least one photo to upload.";
      setLocalError(msg);
      onError(msg);
      return;
    }

    if (!categoryId) {
      const msg = "Create or choose a category before uploading.";
      setLocalError(msg);
      onError(msg);
      return;
    }

    const total = pendingFiles.length;
    const uploadedResults: Array<SlideUploadInput & { bytes: number; mimeType: string } | null> =
      new Array(total).fill(null);
    const uploadedPublicIds: string[] = [];
    let completedCount = 0;
    let firstError: Error | null = null;
    let nextIndex = 0;

    setProgressLabel(`Uploading 0/${total}…`);

    async function runWorker() {
      while (true) {
        if (firstError) return;
        const idx = nextIndex;
        nextIndex += 1;
        if (idx >= total) return;

        const target = pendingFiles[idx];
        try {
          const outcome = await uploadImageToCloudinary(target.file, (stage) => {
            if (firstError) return;
            const verb =
              stage === "compressing"
                ? "Compressing"
                : stage === "signing"
                  ? "Authorizing"
                  : "Uploading";
            setProgressLabel(`${verb} (${completedCount}/${total} done)…`);
          });
          uploadedPublicIds.push(outcome.publicId);
          uploadedResults[idx] = {
            cloudinaryPublicId: outcome.publicId,
            width: outcome.width,
            height: outcome.height,
            bytes: outcome.bytes,
            mimeType: outcome.mimeType,
          };
          completedCount += 1;
          if (!firstError) {
            setProgressLabel(`Uploaded ${completedCount}/${total}…`);
          }
        } catch (err) {
          if (!firstError) {
            firstError =
              err instanceof Error ? err : new Error("Photo upload failed.");
          }
          return;
        }
      }
    }

    try {
      const workers = Array.from(
        { length: Math.min(MAX_CONCURRENT_UPLOADS, total) },
        () => runWorker()
      );
      await Promise.all(workers);

      if (firstError) {
        throw firstError;
      }

      const slides: SlideUploadInput[] = uploadedResults.map((entry) => {
        if (!entry) {
          throw new Error("Incomplete upload result.");
        }
        return {
          cloudinaryPublicId: entry.cloudinaryPublicId,
          width: entry.width,
          height: entry.height,
        };
      });

      setProgressLabel("Saving design to catalog…");
      const result = await createImageAction({
        slides,
        title,
        description,
        categoryId,
        tags: tagsText,
        isFeatured,
      });

      if (!result.ok) {
        await Promise.all(uploadedPublicIds.map(cleanupCloudinaryUpload));
        setLocalError(result.error);
        onError(result.error);
        return;
      }

      const primary = uploadedResults[0]!;
      const totalKb = Math.max(
        1,
        Math.round(
          uploadedResults.reduce((sum, entry) => sum + (entry?.bytes ?? 0), 0) /
            1024
        )
      );
      const formatLabel =
        primary.mimeType === "image/jpeg" ? "JPEG" : "WebP";

      clearAllFiles();
      setTitle("");
      setDescription("");
      setTagsText("");
      setIsFeatured(false);
      onSuccess(
        `Design uploaded (${total} photo${total === 1 ? "" : "s"}, ${primary.width}×${primary.height} primary, ${totalKb} KB ${formatLabel}).`
      );
    } catch (error) {
      if (uploadedPublicIds.length > 0) {
        await Promise.all(uploadedPublicIds.map(cleanupCloudinaryUpload));
      }
      const msg =
        error instanceof Error ? error.message : "Could not upload design.";
      setLocalError(msg);
      onError(msg);
    } finally {
      setProgressLabel(null);
    }
  }

  return (
    <section
      aria-labelledby="upload-design-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
    >
      <div>
        <h2
          id="upload-design-heading"
          className="font-display text-xl font-semibold text-foreground"
        >
          Upload design
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Add up to {MAX_SLIDES_PER_DESIGN} photos per design. Resizes to
          ≤2560px WebP (Safari JPEG fallback), strips EXIF, and uploads to{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
            cement-designs/
          </code>
          .
        </p>
      </div>

      {!cloudinaryConfigured && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          Cloudinary environment variables are missing. Add{" "}
          <code>NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME</code>,{" "}
          <code>CLOUDINARY_API_KEY</code>, and <code>CLOUDINARY_API_SECRET</code>.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="admin-upload-file"
              className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
            >
              Design photos
            </label>
            {pendingFiles.length > 0 && pendingFiles.length < MAX_SLIDES_PER_DESIGN && (
              <label
                htmlFor="admin-upload-file"
                className="cursor-pointer text-xs font-medium text-foreground underline underline-offset-2 transition hover:opacity-80"
              >
                + Add more
              </label>
            )}
          </div>

          {pendingFiles.length > 0 ? (
            <DesignSlidesManager
              slides={pendingFiles.map((item) => ({
                key: item.key,
                previewUrl: item.previewUrl,
                label: item.file.name,
              }))}
              disabled={busy}
              onReorder={handleReorder}
              onRemove={handleRemove}
            />
          ) : (
            <label
              htmlFor="admin-upload-file"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-muted-foreground/35 bg-background px-4 py-7 text-center transition hover:border-ring hover:bg-accent/50"
            >
              <ImagePlus className="size-7 text-muted-foreground" />
              <span className="mt-2 text-sm font-medium text-foreground">
                Choose 1–{MAX_SLIDES_PER_DESIGN} JPG, PNG, or WebP photos
              </span>
              <span className="mt-0.5 text-xs text-muted-foreground">
                Automatically compressed before upload · Slide #1 is Primary
              </span>
            </label>
          )}

          <input
            ref={fileInputRef}
            id="admin-upload-file"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif,image/*"
            disabled={busy || pendingFiles.length >= MAX_SLIDES_PER_DESIGN}
            onChange={(e) => appendFiles(e.target.files)}
            className="sr-only"
          />
        </div>

        <div>
          <label
            htmlFor="admin-upload-title"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Title
          </label>
          <input
            id="admin-upload-title"
            type="text"
            value={title}
            maxLength={MAX_TITLE_LENGTH}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Lotus Ceiling Medallion"
            className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
          />
        </div>

        <div>
          <label
            htmlFor="admin-upload-desc"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Description
          </label>
          <textarea
            id="admin-upload-desc"
            rows={3}
            value={description}
            maxLength={MAX_DESCRIPTION_LENGTH}
            disabled={busy}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief craft notes, motif details, or room placement…"
            className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
          />
        </div>

        <div>
          <label
            htmlFor="admin-upload-category"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Category
          </label>
          <select
            id="admin-upload-category"
            value={categoryId}
            disabled={busy || categories.length === 0}
            onChange={(e) => setCategoryId(e.target.value)}
            required
            className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
          >
            {categories.length === 0 ? (
              <option value="">No categories available</option>
            ) : (
              categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label
            htmlFor="admin-upload-tags"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Tags (comma-separated)
          </label>
          <input
            id="admin-upload-tags"
            type="text"
            value={tagsText}
            disabled={busy}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="e.g. peacock, floral, exterior"
            className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
          />
          <TagSuggestionsChips
            existingImages={existingImages}
            categoryId={categoryId}
            tagsText={tagsText}
            disabled={busy}
            onChangeTagsText={setTagsText}
          />
          {normalizedPreviewTags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {normalizedPreviewTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-secondary-foreground"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5">
          <span className="flex items-center gap-2 text-xs font-medium text-foreground">
            <Star className={`size-4 ${isFeatured ? "fill-amber-500 text-amber-500" : "text-muted-foreground"}`} />
            <span>
              Featured design
              <span className="block text-[11px] font-normal text-muted-foreground">
                Shown ahead of standard designs in Home &amp; Category feeds
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={isFeatured}
            disabled={busy}
            onChange={(e) => setIsFeatured(e.target.checked)}
            className="size-4 accent-primary"
          />
        </label>

        {localError && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
          >
            {localError}
          </p>
        )}

        <button
          type="submit"
          disabled={
            busy ||
            !cloudinaryConfigured ||
            categories.length === 0 ||
            pendingFiles.length === 0
          }
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy && progressLabel ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>{progressLabel}</span>
            </>
          ) : (
            <>
              <Upload className="size-4" />
              <span>
                Upload design
                {pendingFiles.length > 1 ? ` (${pendingFiles.length} photos)` : ""}
              </span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
