"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { FolderPlus, Image as ImageIcon, Trash2 } from "lucide-react";
import {
  createCategoryAction,
  deleteCategoryAction,
  setCategoryCoverAction,
} from "@/app/admin/actions";
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_CATEGORY_SLUG_LENGTH,
  isValidCategorySlug,
  safeFeedThumbUrl,
  slugifyCategoryName,
} from "@/lib/admin-helpers";
import { ConfirmDialog } from "./ConfirmDialog";
import type { AdminCategory, AdminImage } from "./types";

interface CategoriesPanelProps {
  categories: AdminCategory[];
  images: AdminImage[];
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function CategoriesPanel({
  categories,
  images,
  onSuccess,
  onError,
}: CategoriesPanelProps) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [coverCatId, setCoverCatId] = useState(categories[0]?.id ?? "");
  const [coverImageId, setCoverImageId] = useState(
    categories[0]?.coverImageId ?? ""
  );
  const [savingCover, setSavingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const imagesByCategory = useMemo(() => {
    const map = new Map<string, AdminImage[]>();
    for (const img of images) {
      const list = map.get(img.categoryId) ?? [];
      list.push(img);
      map.set(img.categoryId, list);
    }
    return map;
  }, [images]);

  const imageById = useMemo(
    () => new Map(images.map((img) => [img.id, img])),
    [images]
  );

  useEffect(() => {
    if (!categories.length) {
      setCoverCatId("");
      setCoverImageId("");
      return;
    }

    const activeCategory =
      categories.find((c) => c.id === coverCatId) ?? categories[0];
    if (activeCategory.id !== coverCatId) {
      setCoverCatId(activeCategory.id);
    }
    setCoverImageId(activeCategory.coverImageId ?? "");
  }, [categories, coverCatId]);

  const selectedCategoryImages = useMemo(
    () => (coverCatId ? imagesByCategory.get(coverCatId) ?? [] : []),
    [coverCatId, imagesByCategory]
  );

  const selectedCoverPreview = useMemo(() => {
    if (!coverImageId) return null;
    const img = imageById.get(coverImageId);
    return img ? safeFeedThumbUrl(img.cloudinaryPublicId) : null;
  }, [coverImageId, imageById]);

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (!slugManuallyEdited) {
      setSlug(slugifyCategoryName(nextName));
    }
  }

  function handleSlugChange(nextSlug: string) {
    const cleaned = nextSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, MAX_CATEGORY_SLUG_LENGTH);
    setSlug(cleaned);
    setSlugManuallyEdited(cleaned.length > 0);
  }

  async function handleCreateCategory(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddError(null);

    const trimmedName = name.trim();
    const trimmedSlug = slug.trim().toLowerCase();

    if (!trimmedName) {
      setAddError("Enter a category name.");
      return;
    }
    if (!isValidCategorySlug(trimmedSlug)) {
      setAddError(
        "Slug must use only lowercase letters, numbers, and single hyphens."
      );
      return;
    }

    setAdding(true);
    try {
      const result = await createCategoryAction({
        name: trimmedName,
        slug: trimmedSlug,
      });

      if (!result.ok) {
        setAddError(result.error);
        onError(result.error);
        return;
      }

      setName("");
      setSlug("");
      setSlugManuallyEdited(false);
      onSuccess(`Added category "${trimmedName}".`);
    } catch {
      setAddError("Could not create category.");
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveCover(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCoverError(null);

    if (!coverCatId) {
      setCoverError("Choose a category.");
      return;
    }

    setSavingCover(true);
    try {
      const result = await setCategoryCoverAction({
        categoryId: coverCatId,
        imageId: coverImageId || null,
      });

      if (!result.ok) {
        setCoverError(result.error);
        onError(result.error);
        return;
      }

      const catName =
        categories.find((c) => c.id === coverCatId)?.name ?? "Category";
      onSuccess(
        coverImageId
          ? `Updated cover image for "${catName}".`
          : `Cleared cover image for "${catName}".`
      );
    } catch {
      setCoverError("Could not update category cover.");
    } finally {
      setSavingCover(false);
    }
  }

  async function handleConfirmDeleteCategory() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await deleteCategoryAction(deleteTarget.id);
      if (!result.ok) {
        onError(result.error);
        setDeleteTarget(null);
        return;
      }
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      onSuccess(`Deleted empty category "${deletedName}".`);
    } catch {
      onError("Could not delete category.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Add Category */}
        <section
          aria-labelledby="add-category-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
        >
          <h2
            id="add-category-heading"
            className="font-display text-xl font-semibold text-foreground"
          >
            Add category
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Create a new design section. Categories can only be deleted when empty.
          </p>

          <form onSubmit={handleCreateCategory} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-cat-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
              >
                Category name
              </label>
              <input
                id="admin-cat-name"
                type="text"
                required
                maxLength={MAX_CATEGORY_NAME_LENGTH}
                value={name}
                disabled={adding}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Outdoor Features"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <div>
              <label
                htmlFor="admin-cat-slug"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
              >
                URL slug
              </label>
              <input
                id="admin-cat-slug"
                type="text"
                required
                maxLength={MAX_CATEGORY_SLUG_LENGTH}
                value={slug}
                disabled={adding}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="e.g. outdoor-features"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
              {slug && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Route: <code>/category/{slug}</code>
                </p>
              )}
            </div>

            {addError && (
              <p
                role="alert"
                className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
              >
                {addError}
              </p>
            )}

            <button
              type="submit"
              disabled={adding}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
            >
              <FolderPlus className="size-4" />
              <span>{adding ? "Adding…" : "Add category"}</span>
            </button>
          </form>
        </section>

        {/* Set Category Cover */}
        <section
          aria-labelledby="category-cover-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
        >
          <h2
            id="category-cover-heading"
            className="font-display text-xl font-semibold text-foreground"
          >
            Category cover image
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose a cover from designs belonging to that same category.
          </p>

          <form onSubmit={handleSaveCover} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-cover-cat"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
              >
                Category
              </label>
              <select
                id="admin-cover-cat"
                value={coverCatId}
                disabled={savingCover || categories.length === 0}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCoverCatId(nextId);
                  const nextCat = categories.find((c) => c.id === nextId);
                  setCoverImageId(nextCat?.coverImageId ?? "");
                  setCoverError(null);
                }}
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({imagesByCategory.get(cat.id)?.length ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-cover-img"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
              >
                Cover image
              </label>
              <select
                id="admin-cover-img"
                value={coverImageId}
                disabled={savingCover || categories.length === 0}
                onChange={(e) => setCoverImageId(e.target.value)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">None (use fallback surface)</option>
                {selectedCategoryImages.map((img) => (
                  <option key={img.id} value={img.id}>
                    {img.title || img.cloudinaryPublicId}
                  </option>
                ))}
              </select>
              {selectedCategoryImages.length === 0 && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Upload at least one design in this category to assign a cover.
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-border bg-background p-3">
              {selectedCoverPreview ? (
                <img
                  src={selectedCoverPreview}
                  alt="Selected category cover"
                  width={64}
                  height={64}
                  className="size-16 shrink-0 rounded-lg object-cover bg-muted"
                />
              ) : (
                <div className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground">
                  <ImageIcon className="size-5" />
                </div>
              )}
              <div className="min-w-0 text-xs">
                <p className="font-medium text-foreground">
                  {coverImageId
                    ? imageById.get(coverImageId)?.title || "Selected cover"
                    : "No cover selected"}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Shown on the home page category carousel.
                </p>
              </div>
            </div>

            {coverError && (
              <p
                role="alert"
                className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
              >
                {coverError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingCover || categories.length === 0}
              className="inline-flex h-10 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
            >
              {savingCover ? "Saving…" : "Set category cover"}
            </button>
          </form>
        </section>
      </div>

      {/* Category Directory */}
      <section
        aria-labelledby="categories-list-heading"
        className="rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
      >
        <h2
          id="categories-list-heading"
          className="font-display text-xl font-semibold text-foreground"
        >
          All categories ({categories.length})
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Categories containing designs cannot be deleted until empty.
        </p>

        <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-background">
          {categories.map((cat) => {
            const count = imagesByCategory.get(cat.id)?.length ?? 0;
            const coverImg = cat.coverImageId
              ? imageById.get(cat.coverImageId)
              : null;
            const coverUrl = safeFeedThumbUrl(coverImg?.cloudinaryPublicId);

            return (
              <div
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={`${cat.name} cover`}
                      width={44}
                      height={44}
                      loading="lazy"
                      decoding="async"
                      className="size-11 shrink-0 rounded-lg border border-border object-cover bg-muted"
                    />
                  ) : (
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground">
                      <ImageIcon className="size-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {cat.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      <code>/category/{cat.slug}</code> · {count} design
                      {count === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {count > 0 && (
                    <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                      In use
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={count > 0}
                    onClick={() => setDeleteTarget(cat)}
                    title={
                      count > 0
                        ? "Move or delete all designs in this category before deleting"
                        : `Delete ${cat.name}`
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/8 px-3 text-xs font-medium text-destructive transition hover:bg-destructive/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-60"
                  >
                    <Trash2 className="size-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete empty category?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (/category/${deleteTarget.slug})? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete category"
        pending={deleting}
        onConfirm={handleConfirmDeleteCategory}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
