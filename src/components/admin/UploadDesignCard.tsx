"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ImagePlus, Loader2, Upload, X } from "lucide-react";
import { createImageAction } from "@/app/admin/actions";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  normalizeTags,
} from "@/lib/admin-helpers";
import {
  cleanupCloudinaryUpload,
  uploadImageToCloudinary,
  type UploadStage,
} from "@/lib/cloudinary.client";
import type { AdminCategory } from "./types";

interface UploadDesignCardProps {
  categories: AdminCategory[];
  cloudinaryConfigured: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const STAGE_LABEL: Record<UploadStage | "saving", string> = {
  compressing: "Compressing image (≤2000px WebP)…",
  signing: "Authorizing upload…",
  uploading: "Uploading to Cloudinary…",
  saving: "Saving design to catalog…",
};

export function UploadDesignCard({
  categories,
  cloudinaryConfigured,
  onSuccess,
  onError,
}: UploadDesignCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [tagsText, setTagsText] = useState("");
  const [stage, setStage] = useState<UploadStage | "saving" | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!categories.length) {
      setCategoryId("");
      return;
    }
    if (!categories.some((c) => c.id === categoryId)) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const normalizedPreviewTags = normalizeTags(tagsText);
  const busy = stage !== null;

  function clearSelectedFile() {
    setSelectedFile(null);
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

    if (!selectedFile) {
      setLocalError("Choose an image file to upload.");
      return;
    }

    if (!categoryId) {
      setLocalError("Create or choose a category before uploading.");
      return;
    }

    let uploadedPublicId: string | null = null;
    try {
      const uploaded = await uploadImageToCloudinary(selectedFile, (next) =>
        setStage(next)
      );
      uploadedPublicId = uploaded.publicId;

      setStage("saving");
      const result = await createImageAction({
        cloudinaryPublicId: uploaded.publicId,
        width: uploaded.width,
        height: uploaded.height,
        title,
        description,
        categoryId,
        tags: tagsText,
      });

      if (!result.ok) {
        await cleanupCloudinaryUpload(uploaded.publicId);
        setLocalError(result.error);
        onError(result.error);
        return;
      }

      clearSelectedFile();
      setTitle("");
      setDescription("");
      setTagsText("");
      onSuccess(
        `Design uploaded (${uploaded.width}×${uploaded.height}, ${Math.max(1, Math.round(uploaded.bytes / 1024))} KB WebP).`
      );
    } catch (error) {
      if (uploadedPublicId) {
        await cleanupCloudinaryUpload(uploadedPublicId);
      }
      const msg =
        error instanceof Error ? error.message : "Could not upload design.";
      setLocalError(msg);
      onError(msg);
    } finally {
      setStage(null);
    }
  }

  return (
    <section
      aria-labelledby="upload-design-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="upload-design-heading"
            className="font-display text-xl font-semibold text-foreground"
          >
            Upload design
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Resizes to ≤2000px WebP in your browser, strips EXIF, and uploads to{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              cement-designs/
            </code>
            .
          </p>
        </div>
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
        <div>
          <label
            htmlFor="admin-upload-file"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Design photo
          </label>

          {previewUrl && selectedFile ? (
            <div className="relative overflow-hidden rounded-xl border border-border bg-muted/40">
              <img
                src={previewUrl}
                alt="Selected design preview"
                className="max-h-56 w-full object-contain bg-muted/30"
              />
              <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-3 py-2 text-xs">
                <span className="truncate font-medium text-foreground">
                  {selectedFile.name} (
                  {Math.max(1, Math.round(selectedFile.size / 1024))} KB original)
                </span>
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  disabled={busy}
                  aria-label="Remove selected file"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:opacity-50"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <label
              htmlFor="admin-upload-file"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-muted-foreground/35 bg-background px-4 py-7 text-center transition hover:border-ring hover:bg-accent/50"
            >
              <ImagePlus className="size-7 text-muted-foreground" />
              <span className="mt-2 text-sm font-medium text-foreground">
                Choose a JPG, PNG, or WebP photo
              </span>
              <span className="mt-0.5 text-xs text-muted-foreground">
                Automatically compressed before upload
              </span>
            </label>
          )}

          <input
            ref={fileInputRef}
            id="admin-upload-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/*"
            disabled={busy}
            onChange={(e) => {
              setLocalError(null);
              setSelectedFile(e.target.files?.[0] ?? null);
            }}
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
          disabled={busy || !cloudinaryConfigured || categories.length === 0}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy && stage ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>{STAGE_LABEL[stage]}</span>
            </>
          ) : (
            <>
              <Upload className="size-4" />
              <span>Upload design</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
