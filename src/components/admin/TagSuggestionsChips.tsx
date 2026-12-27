"use client";

import { useMemo, useState } from "react";
import { normalizeTags } from "@/lib/admin-helpers";
import type { AdminImage } from "./types";

interface TagSuggestionsChipsProps {
  existingImages: AdminImage[];
  categoryId: string;
  tagsText: string;
  disabled?: boolean;
  onChangeTagsText: (next: string) => void;
}

const DEFAULT_VISIBLE_TAGS = 12;

export function TagSuggestionsChips({
  existingImages,
  categoryId,
  tagsText,
  disabled = false,
  onChangeTagsText,
}: TagSuggestionsChipsProps) {
  const [showAll, setShowAll] = useState(false);

  const selectedSet = useMemo(
    () => new Set(normalizeTags(tagsText)),
    [tagsText]
  );

  const sortedTags = useMemo(() => {
    const categoryCounts = new Map<string, number>();
    const totalCounts = new Map<string, number>();

    for (const img of existingImages) {
      const inCategory = Boolean(categoryId && img.categoryId === categoryId);
      for (const rawTag of img.tags) {
        const tag = rawTag.trim().toLowerCase();
        if (!tag) continue;
        totalCounts.set(tag, (totalCounts.get(tag) ?? 0) + 1);
        if (inCategory) {
          categoryCounts.set(tag, (categoryCounts.get(tag) ?? 0) + 1);
        }
      }
    }

    return Array.from(totalCounts.entries())
      .map(([tag, total]) => ({
        tag,
        total,
        catCount: categoryCounts.get(tag) ?? 0,
      }))
      .sort((a, b) => {
        if (b.catCount !== a.catCount) return b.catCount - a.catCount;
        if (b.total !== a.total) return b.total - a.total;
        return a.tag.localeCompare(b.tag);
      });
  }, [existingImages, categoryId]);

  if (sortedTags.length === 0) return null;

  const visibleTags = showAll
    ? sortedTags
    : sortedTags.slice(0, DEFAULT_VISIBLE_TAGS);
  const hiddenCount = sortedTags.length - visibleTags.length;

  function handleToggleTag(tag: string) {
    if (disabled) return;
    const current = normalizeTags(tagsText);
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    onChangeTagsText(next.join(", "));
  }

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {visibleTags.map(({ tag }) => {
          const active = selectedSet.has(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => handleToggleTag(tag)}
              disabled={disabled}
              aria-pressed={active}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-muted-foreground hover:border-ring hover:bg-accent hover:text-foreground"
              }`}
            >
              {active ? "✓ " : "+ "}
              {tag}
            </button>
          );
        })}

        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground underline underline-offset-2 transition hover:text-foreground"
          >
            Show all {sortedTags.length} tags
          </button>
        )}

        {showAll && sortedTags.length > DEFAULT_VISIBLE_TAGS && (
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground underline underline-offset-2 transition hover:text-foreground"
          >
            Show fewer
          </button>
        )}
      </div>
    </div>
  );
}
