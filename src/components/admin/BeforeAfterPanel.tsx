"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Search, Trash2, Upload, X } from "lucide-react";
import {
  clearBeforeAfterAction,
  saveBeforeAfterAction,
} from "@/app/admin/actions";
import { safeFeedThumbUrl } from "@/lib/admin-helpers";
import {
  cleanupCloudinaryUpload,
  uploadImageToCloudinary,
  type UploadStage,
} from "@/lib/cloudinary.client";
import { ConfirmDialog } from "./ConfirmDialog";
import type { AdminBeforeAfter, AdminCategory, AdminImage } from "./types";

interface BeforeAfterPanelProps {
  beforeAfter: AdminBeforeAfter;
  images: AdminImage[];
  categories: AdminCategory[];
  cloudinaryConfigured: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string, shouldRefresh?: boolean) => void;
}

const STAGE_LABEL: Record<UploadStage | "saving", string> = {
  compressing: "Compressing Before photo…",
  signing: "Authorizing upload…",
  uploading: "Uploading Before photo…",
  saving: "Saving showcase…",
};

export function BeforeAfterPanel({
  beforeAfter,
  images,
  categories,
  cloudinaryConfigured,
  onSuccess,
  onError,
}: BeforeAfterPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingBeforeFile, setPendingBeforeFile] = useState<File | null>(null);
  const [pendingBeforePreview, setPendingBeforePreview] = useState<string | null>(
    null
  );
  const [selectedAfterId, setSelectedAfterId] = useState<string | null>(
    beforeAfter.afterImageId
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [stage, setStage] = useState<UploadStage | "saving" | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setSelectedAfterId(beforeAfter.afterImageId);
  }, [beforeAfter.afterImageId]);

  useEffect(() => {
    if (!pendingBeforeFile) {
      setPendingBeforePreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingBeforeFile);
    setPendingBeforePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingBeforeFile]);

  const categoryMap = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat.name])),
    [categories]
  );

  const selectedAfterImage = useMemo(
    () => images.find((img) => img.id === selectedAfterId) ?? null,
    [images, selectedAfterId]
  );

  const filteredGallery = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (filterCategoryId && img.categoryId !== filterCategoryId) return false;
      if (!q) return true;
      return (
        img.title.toLowerCase().includes(q) ||
        img.tags.some((t) => t.includes(q)) ||
        (categoryMap.get(img.categoryId)?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [images, filterCategoryId, searchQuery, categoryMap]);

  const savedBeforeUrl = safeFeedThumbUrl(beforeAfter.beforePublicId);
  const activeBeforeUrl = pendingBeforePreview ?? savedBeforeUrl;
  const activeAfterUrl = selectedAfterImage
    ? safeFeedThumbUrl(selectedAfterImage.cloudinaryPublicId)
    : null;

  const busy = stage !== null || clearing;
  const hasSavedState = Boolean(
    beforeAfter.beforePublicId || beforeAfter.afterImageId
  );

  function clearPendingFile() {
    setPendingBeforeFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleSave() {
    setLocalError(null);

    if (!pendingBeforeFile && !beforeAfter.beforePublicId) {
      setLocalError("Choose a Before photo from your device first.");
      return;
    }

    if (!selectedAfterId || !selectedAfterImage) {
      setLocalError("Pick an After design from the gallery below.");
      return;
    }

    if (pendingBeforeFile && !cloudinaryConfigured) {
      const msg = "Cloudinary is not configured in environment variables.";
      setLocalError(msg);
      onError(msg);
      return;
    }

    let uploadedNewPublicId: string | null = null;
    try {
      let beforePublicId = beforeAfter.beforePublicId ?? "";
      let beforeWidth = beforeAfter.beforeWidth ?? 0;
      let beforeHeight = beforeAfter.beforeHeight ?? 0;

      if (pendingBeforeFile) {
        const uploaded = await uploadImageToCloudinary(
          pendingBeforeFile,
          (next) => setStage(next),
          { maxDimension: 2000, quality: 0.85 }
        );
        uploadedNewPublicId = uploaded.publicId;
        beforePublicId = uploaded.publicId;
        beforeWidth = uploaded.width;
        beforeHeight = uploaded.height;
      }

      setStage("saving");
      const result = await saveBeforeAfterAction({
        beforePublicId,
        beforeWidth,
        beforeHeight,
        afterImageId: selectedAfterId,
      });

      if (!result.ok) {
        if (uploadedNewPublicId) {
          await cleanupCloudinaryUpload(uploadedNewPublicId);
        }
        setLocalError(result.error);
        onError(result.error);
        return;
      }

      clearPendingFile();
      onSuccess("Saved Before & After showcase.");
    } catch (error) {
      if (uploadedNewPublicId) {
        await cleanupCloudinaryUpload(uploadedNewPublicId);
      }
      const msg =
        error instanceof Error
          ? error.message
          : "Could not save Before & After showcase.";
      setLocalError(msg);
      onError(msg);
    } finally {
      setStage(null);
    }
  }

  async function handleConfirmClear() {
    setClearing(true);
    setLocalError(null);
    try {
      const result = await clearBeforeAfterAction();
      if (!result.ok) {
        onError(result.error);
        setConfirmClearOpen(false);
        return;
      }
      clearPendingFile();
      setSelectedAfterId(null);
      setConfirmClearOpen(false);
      if (result.warning) {
        onError(result.warning, true);
        return;
      }
      onSuccess("Cleared Before & After showcase (slider hidden on home page).");
    } catch {
      onError("Could not clear Before & After showcase.");
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  }

  return (
    <section
      aria-labelledby="before-after-heading"
      className="space-y-6 rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
    >
      <div>
        <h2
          id="before-after-heading"
          className="font-display text-xl font-semibold text-foreground"
        >
          Before &amp; After showcase
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          <strong>Before:</strong> upload a raw site photo from your device.{" "}
          <strong>After:</strong> select a finished design already in the gallery.
          Clearing hides the comparison slider on the home page.
        </p>
      </div>

      {/* Preview Slots */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Before (Raw surface)
            </span>
            {pendingBeforeFile && (
              <button
                type="button"
                onClick={clearPendingFile}
                disabled={busy}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition hover:text-foreground"
              >
                <X className="size-3.5" />
                Discard new file
              </button>
            )}
          </div>

          {activeBeforeUrl ? (
            <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
              <img
                src={activeBeforeUrl}
                alt="Before preview"
                className="h-44 w-full object-cover"
              />
              <p className="border-t border-border bg-card px-3 py-1.5 text-[11px] text-muted-foreground">
                {pendingBeforeFile
                  ? `Pending upload: ${pendingBeforeFile.name}`
                  : `Saved (${beforeAfter.beforeWidth ?? "?"}×${beforeAfter.beforeHeight ?? "?"})`}
              </p>
            </div>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-muted-foreground/35 bg-muted/25 text-center text-xs text-muted-foreground">
              <ImagePlus className="size-6 opacity-70" />
              <span className="mt-1.5">No Before photo selected</span>
            </div>
          )}

          <div className="mt-3">
            <label
              htmlFor="ba-before-file"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-card px-4 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
            >
              <Upload className="size-3.5" />
              <span>
                {activeBeforeUrl ? "Replace Before photo" : "Choose Before photo"}
              </span>
            </label>
            <input
              ref={fileInputRef}
              id="ba-before-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/*"
              disabled={busy}
              onChange={(e) => {
                setLocalError(null);
                setPendingBeforeFile(e.target.files?.[0] ?? null);
              }}
              className="sr-only"
            />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              After (Finished design)
            </span>
            {selectedAfterImage && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground">
                {categoryMap.get(selectedAfterImage.categoryId) ?? "Design"}
              </span>
            )}
          </div>

          {activeAfterUrl && selectedAfterImage ? (
            <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
              <img
                src={activeAfterUrl}
                alt={selectedAfterImage.title || "After preview"}
                className="h-44 w-full object-cover"
              />
              <p className="truncate border-t border-border bg-card px-3 py-1.5 text-[11px] text-muted-foreground">
                {selectedAfterImage.title || "Untitled design"} (
                {selectedAfterImage.width}×{selectedAfterImage.height})
              </p>
            </div>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-muted-foreground/35 bg-muted/25 text-center text-xs text-muted-foreground">
              <span>Pick an After design from the gallery below</span>
            </div>
          )}
        </div>
      </div>

      {localError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
        >
          {localError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
        >
          {stage ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>{STAGE_LABEL[stage]}</span>
            </>
          ) : (
            <span>Save Before &amp; After</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setConfirmClearOpen(true)}
          disabled={busy || !hasSavedState}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/8 px-4 text-sm font-medium text-destructive transition hover:bg-destructive/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-60"
        >
          <Trash2 className="size-3.5" />
          <span>Clear showcase</span>
        </button>
      </div>

      {/* Gallery Picker for After */}
      <div className="border-t border-border pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-foreground">
            Choose the After design from gallery ({filteredGallery.length})
          </h3>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-48 sm:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search gallery…"
                aria-label="Search gallery for After design"
                className="h-9 w-full rounded-full border border-input bg-background pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <select
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              aria-label="Filter After picker by category"
              className="h-9 rounded-full border border-input bg-background px-3 text-xs font-medium text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredGallery.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border bg-background px-4 py-8 text-center text-xs text-muted-foreground">
            {images.length === 0
              ? "Upload designs on the Designs tab first so you can pick an After photo."
              : "No gallery designs match your filter."}
          </p>
        ) : (
          <div className="mt-4 grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredGallery.map((img) => {
              const thumb = safeFeedThumbUrl(img.cloudinaryPublicId);
              const isSelected = selectedAfterId === img.id;

              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    setSelectedAfterId(img.id);
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-background p-2 text-left transition ${
                    isSelected
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-border hover:border-muted-foreground/50"
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted">
                    {thumb && (
                      <img
                        src={thumb}
                        alt={img.title || "Gallery design"}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    )}
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                        <Check className="size-3" />
                      </span>
                    )}
                  </div>
                  <p className="mt-2 truncate text-xs font-medium text-foreground">
                    {img.title || "Untitled design"}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {categoryMap.get(img.categoryId) ?? ""}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear Before & After showcase?"
        description="This removes the Before photo from Cloudinary and hides the Before & After section on the home page."
        confirmLabel="Clear showcase"
        pending={clearing}
        onConfirm={handleConfirmClear}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </section>
  );
}
