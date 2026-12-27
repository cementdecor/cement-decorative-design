"use client";

import { useMemo, useState, type FormEvent } from "react";
import { FolderPlus, Trash2 } from "lucide-react";
import {
  createCategoryAction,
  deleteCategoryAction,
} from "@/app/admin/actions";
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_CATEGORY_SLUG_LENGTH,
  isValidCategorySlug,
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

  const [deleteTarget, setDeleteTarget] = useState<AdminCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const imageCountsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const img of images) {
      map.set(img.categoryId, (map.get(img.categoryId) ?? 0) + 1);
    }
    return map;
  }, [images]);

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
    <div className="grid items-start gap-6 lg:grid-cols-[380px_1fr]">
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
            const count = imageCountsByCategory.get(cat.id) ?? 0;

            return (
              <div
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {cat.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <code>/category/{cat.slug}</code> · {count} design
                    {count === 1 ? "" : "s"}
                  </p>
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
