"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Pencil, Search, Trash2, X } from "lucide-react";
import { deleteImageAction, updateImageAction } from "@/app/admin/actions";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  formatAdminDate,
  normalizeTags,
  safeFeedThumbUrl,
} from "@/lib/admin-helpers";
import { ConfirmDialog } from "./ConfirmDialog";
import type { AdminCategory, AdminImage } from "./types";

interface ImagesTablePanelProps {
  images: AdminImage[];
  categories: AdminCategory[];
  beforeAfterAfterId: string | null;
  onSuccess: (message: string) => void;
  onError: (message: string, shouldRefresh?: boolean) => void;
}

export function ImagesTablePanel({
  images,
  categories,
  beforeAfterAfterId,
  onSuccess,
  onError,
}: ImagesTablePanelProps) {
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [editingImage, setEditingImage] = useState<AdminImage | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminImage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories]
  );

  const coverImageCategoryNames = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const cat of categories) {
      if (!cat.coverImageId) continue;
      const existing = map.get(cat.coverImageId) ?? [];
      existing.push(cat.name);
      map.set(cat.coverImageId, existing);
    }
    return map;
  }, [categories]);

  const countByCategoryId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const img of images) {
      counts.set(img.categoryId, (counts.get(img.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [images]);

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (filterCategoryId && img.categoryId !== filterCategoryId) return false;
      if (!q) return true;
      const catName = categoryById.get(img.categoryId)?.name.toLowerCase() ?? "";
      return (
        img.title.toLowerCase().includes(q) ||
        img.description.toLowerCase().includes(q) ||
        img.cloudinaryPublicId.toLowerCase().includes(q) ||
        catName.includes(q) ||
        img.tags.some((t) => t.includes(q))
      );
    });
  }, [images, filterCategoryId, searchQuery, categoryById]);

  useEffect(() => {
    if (!editingImage || editSaving) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setEditingImage(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingImage, editSaving]);

  function openEditModal(img: AdminImage) {
    setEditingImage(img);
    setEditTitle(img.title);
    setEditDesc(img.description);
    setEditCategoryId(img.categoryId);
    setEditTags(img.tags.join(", "));
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingImage) return;

    setEditSaving(true);
    setEditError(null);
    try {
      const result = await updateImageAction({
        id: editingImage.id,
        title: editTitle,
        description: editDesc,
        categoryId: editCategoryId,
        tags: editTags,
      });

      if (!result.ok) {
        setEditError(result.error);
        return;
      }

      setEditingImage(null);
      onSuccess("Design details updated.");
    } catch {
      setEditError("Failed to save changes.");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await deleteImageAction(deleteTarget.id);
      if (!result.ok) {
        onError(result.error);
        setDeleteTarget(null);
        return;
      }
      const deletedTitle = deleteTarget.title || "Untitled design";
      setDeleteTarget(null);
      if (result.warning) {
        onError(result.warning, true);
        return;
      }
      onSuccess(
        `Deleted "${deletedTitle}" from Cloudinary and database (including any linked references).`
      );
    } catch {
      onError("Failed to delete design.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const editPreviewUrl = editingImage
    ? safeFeedThumbUrl(editingImage.cloudinaryPublicId)
    : null;
  const normalizedEditTags = normalizeTags(editTags);

  return (
    <section
      aria-labelledby="design-catalog-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="design-catalog-heading"
            className="font-display text-xl font-semibold text-foreground"
          >
            Design catalog
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Showing {filteredImages.length} of {images.length} uploaded design
            {images.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by title or tag…"
              aria-label="Filter designs by title or tag"
              className="h-9 w-full rounded-full border border-input bg-background pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <select
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            aria-label="Filter designs by category"
            className="h-9 rounded-full border border-input bg-background px-3.5 text-xs font-medium text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">All categories ({images.length})</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name} ({countByCategoryId.get(cat.id) ?? 0})
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredImages.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border bg-background px-6 py-12 text-center">
          <p className="font-display text-base font-semibold text-foreground">
            {images.length === 0
              ? "No designs uploaded yet"
              : "No matching designs"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {images.length === 0
              ? "Use the Upload design form to add your first cement work photos."
              : "Try clearing the search query or switching category filter."}
          </p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <th className="py-2.5 pr-3">Photo</th>
                <th className="py-2.5 pr-3">Title &amp; details</th>
                <th className="py-2.5 pr-3">Category</th>
                <th className="py-2.5 pr-3">Tags</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredImages.map((img) => {
                const thumbUrl = safeFeedThumbUrl(img.cloudinaryPublicId);
                const categoryName =
                  categoryById.get(img.categoryId)?.name ?? "Unknown";
                const coverFor = coverImageCategoryNames.get(img.id) ?? [];
                const isAfterShowcase = beforeAfterAfterId === img.id;

                return (
                  <tr key={img.id} className="align-middle">
                    <td className="py-3 pr-3">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={img.title || "Design thumbnail"}
                          width={56}
                          height={56}
                          loading="lazy"
                          decoding="async"
                          className="size-13 rounded-lg border border-border object-cover bg-muted"
                        />
                      ) : (
                        <div className="flex size-13 items-center justify-center rounded-lg border border-border bg-muted text-[10px] text-muted-foreground">
                          No img
                        </div>
                      )}
                    </td>

                    <td className="max-w-xs py-3 pr-3">
                      <p className="truncate font-medium text-foreground">
                        {img.title || "Untitled design"}
                      </p>
                      {img.description && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                          {img.description}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>
                          {img.width}×{img.height}
                        </span>
                        <span>·</span>
                        <span>{formatAdminDate(img.createdAt)}</span>
                        {coverFor.length > 0 && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                            Cover: {coverFor.join(", ")}
                          </span>
                        )}
                        {isAfterShowcase && (
                          <span className="rounded-full bg-whatsapp/15 px-2 py-0.5 text-[10px] font-semibold text-whatsapp">
                            After showcase
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span className="inline-block rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-foreground">
                        {categoryName}
                      </span>
                    </td>

                    <td className="max-w-[200px] py-3 pr-3">
                      {img.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {img.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(img)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-input bg-background px-3 text-xs font-medium text-foreground transition hover:bg-accent"
                        >
                          <Pencil className="size-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(img)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/8 px-3 text-xs font-medium text-destructive transition hover:bg-destructive/15"
                        >
                          <Trash2 className="size-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Modal */}
      {editingImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-design-title"
          onClick={() => {
            if (!editSaving) setEditingImage(null);
          }}
        >
          <div
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-soft"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setEditingImage(null)}
              disabled={editSaving}
              aria-label="Close edit dialog"
              className="absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              <X className="size-4" />
            </button>

            <h3
              id="edit-design-title"
              className="font-display text-xl font-semibold text-foreground"
            >
              Edit design
            </h3>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-background p-3">
              {editPreviewUrl && (
                <img
                  src={editPreviewUrl}
                  alt={editingImage.title || "Design preview"}
                  width={56}
                  height={56}
                  className="size-14 shrink-0 rounded-lg object-cover bg-muted"
                />
              )}
              <div className="min-w-0 text-xs text-muted-foreground">
                <p className="truncate font-medium text-foreground">
                  {editingImage.cloudinaryPublicId}
                </p>
                <p className="mt-0.5">
                  {editingImage.width}×{editingImage.height}px
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-design-title-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Title
                </label>
                <input
                  id="edit-design-title-input"
                  type="text"
                  value={editTitle}
                  maxLength={MAX_TITLE_LENGTH}
                  disabled={editSaving}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-design-desc-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Description
                </label>
                <textarea
                  id="edit-design-desc-input"
                  rows={3}
                  value={editDesc}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  disabled={editSaving}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-design-category-select"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Category
                </label>
                <select
                  id="edit-design-category-select"
                  value={editCategoryId}
                  disabled={editSaving}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  required
                  className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-design-tags-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Tags (comma-separated)
                </label>
                <input
                  id="edit-design-tags-input"
                  type="text"
                  value={editTags}
                  disabled={editSaving}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="e.g. ceiling, lotus, exterior"
                  className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                />
                {normalizedEditTags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {normalizedEditTags.map((tag) => (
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

              {editError && (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
                >
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingImage(null)}
                  disabled={editSaving}
                  className="inline-flex h-10 items-center justify-center rounded-full border border-input bg-background px-4 text-sm font-medium text-foreground transition hover:bg-accent disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
                >
                  {editSaving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete design permanently?"
        description={
          deleteTarget
            ? `This will remove "${deleteTarget.title || "Untitled design"}" from Cloudinary and the database, clear any category cover or Before/After reference pointing to it, and delete its favorites and comments.`
            : ""
        }
        confirmLabel="Delete design"
        pending={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
