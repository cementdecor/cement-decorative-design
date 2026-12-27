"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";
import { saveHeroShowcaseAction } from "@/app/admin/actions";
import { safeFeedThumbUrl } from "@/lib/admin-helpers";
import type { AdminCategory, AdminHeroShowcase, AdminImage } from "./types";

interface HeroShowcasePanelProps {
  heroShowcase: AdminHeroShowcase;
  images: AdminImage[];
  categories: AdminCategory[];
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type SlotKey = "slot1Id" | "slot2Id" | "slot3Id";

const SLOTS: Array<{
  key: SlotKey;
  label: string;
  aspectClass: string;
  gridSpanClass: string;
}> = [
  {
    key: "slot1Id",
    label: "Slot 1 · Primary (16:10)",
    aspectClass: "aspect-[16/10]",
    gridSpanClass: "col-span-2",
  },
  {
    key: "slot2Id",
    label: "Slot 2 · Bottom-Left (5:4)",
    aspectClass: "aspect-[5/4]",
    gridSpanClass: "",
  },
  {
    key: "slot3Id",
    label: "Slot 3 · Bottom-Right (5:4)",
    aspectClass: "aspect-[5/4]",
    gridSpanClass: "",
  },
];

export function HeroShowcasePanel({
  heroShowcase,
  images,
  categories,
  onSuccess,
  onError,
}: HeroShowcasePanelProps) {
  const [slotIds, setSlotIds] = useState<Record<SlotKey, string | null>>({
    slot1Id: heroShowcase.slot1Id,
    slot2Id: heroShowcase.slot2Id,
    slot3Id: heroShowcase.slot3Id,
  });
  const [activeSlot, setActiveSlot] = useState<SlotKey>("slot1Id");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSlotIds({
      slot1Id: heroShowcase.slot1Id,
      slot2Id: heroShowcase.slot2Id,
      slot3Id: heroShowcase.slot3Id,
    });
  }, [heroShowcase.slot1Id, heroShowcase.slot2Id, heroShowcase.slot3Id]);

  const categoryMap = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat.name])),
    [categories]
  );

  const imageById = useMemo(
    () => new Map(images.map((img) => [img.id, img])),
    [images]
  );

  const otherSlotIds = useMemo(() => {
    const map = new Map<string, SlotKey>();
    for (const slot of SLOTS) {
      const id = slotIds[slot.key];
      if (id) map.set(id, slot.key);
    }
    return map;
  }, [slotIds]);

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

  const hasChanges =
    slotIds.slot1Id !== heroShowcase.slot1Id ||
    slotIds.slot2Id !== heroShowcase.slot2Id ||
    slotIds.slot3Id !== heroShowcase.slot3Id;

  function assignSlot(slotKey: SlotKey, imageId: string) {
    const existingOwner = otherSlotIds.get(imageId);
    if (existingOwner && existingOwner !== slotKey) {
      onError("Each hero slot must use a different design.");
      return;
    }
    setSlotIds((prev) => ({
      ...prev,
      [slotKey]: imageId,
    }));
  }

  function clearSlot(slotKey: SlotKey) {
    setSlotIds((prev) => ({
      ...prev,
      [slotKey]: null,
    }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const result = await saveHeroShowcaseAction({
        slot1Id: slotIds.slot1Id,
        slot2Id: slotIds.slot2Id,
        slot3Id: slotIds.slot3Id,
      });

      if (!result.ok) {
        onError(result.error);
        return;
      }

      onSuccess("Hero Showcase saved.");
    } catch {
      onError("Could not save Hero Showcase.");
    } finally {
      setSaving(false);
    }
  }

  const activeSlotLabel =
    SLOTS.find((s) => s.key === activeSlot)?.label ?? "Slot 1";

  return (
    <section
      aria-labelledby="hero-showcase-heading"
      className="space-y-6 rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
    >
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <h2
            id="hero-showcase-heading"
            className="font-display text-xl font-semibold text-foreground"
          >
            Hero Showcase
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Pin up to 3 designs for the home page hero collage. Unset slots
            automatically fill from the guest Home Feed order (top popular →
            featured → newest, deduplicated). Hero designs remain visible in the
            feed below.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !hasChanges}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-55"
        >
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Saving…</span>
            </>
          ) : (
            <span>Save Hero Showcase</span>
          )}
        </button>
      </div>

      {/* Visual 3-Frame Preview */}
      <div className="grid max-w-lg grid-cols-2 gap-3 sm:gap-3.5">
        {SLOTS.map((slot) => {
          const selectedId = slotIds[slot.key];
          const selectedImg = selectedId ? imageById.get(selectedId) : null;
          const thumbUrl = selectedImg
            ? safeFeedThumbUrl(selectedImg.cloudinaryPublicId)
            : null;
          const isActive = activeSlot === slot.key;

          return (
            <div
              key={slot.key}
              className={`${slot.gridSpanClass} flex flex-col gap-2`}
            >
              <button
                type="button"
                onClick={() => setActiveSlot(slot.key)}
                className={`group relative ${slot.aspectClass} w-full overflow-hidden rounded-xl border-2 bg-muted text-left transition ${
                  isActive
                    ? "border-primary ring-2 ring-primary/20"
                    : "border-border hover:border-muted-foreground/50"
                }`}
              >
                {thumbUrl && selectedImg ? (
                  <img
                    src={thumbUrl}
                    alt={selectedImg.title || slot.label}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#eceae6] to-[#dedbd4] px-3 text-center">
                    <span className="text-xs font-medium text-muted-foreground">
                      Auto-fill default
                    </span>
                    <span className="mt-0.5 text-[11px] text-muted-foreground/80">
                      Click to pin a design
                    </span>
                  </div>
                )}

                {selectedImg && (
                  <span className="absolute top-2 left-2 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-xs">
                    Pinned
                  </span>
                )}

                <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-card/90 px-2.5 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-xs">
                  {slot.label}
                  {selectedImg?.title ? ` · ${selectedImg.title}` : ""}
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 px-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveSlot(slot.key)}
                  className={`font-medium transition ${
                    isActive
                      ? "text-foreground underline underline-offset-2"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {isActive ? "Selecting for this slot" : "Edit slot"}
                </button>
                {selectedId && (
                  <button
                    type="button"
                    onClick={() => clearSlot(slot.key)}
                    disabled={saving}
                    className="inline-flex items-center gap-1 font-medium text-destructive transition hover:opacity-80 disabled:opacity-50"
                  >
                    <X className="size-3.5" />
                    <span>Clear slot</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Searchable Design Picker */}
      <div className="border-t border-border pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-foreground">
            Pick design for{" "}
            <span className="text-muted-foreground">{activeSlotLabel}</span>
          </h3>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search designs…"
                aria-label="Search designs for Hero Showcase"
                className="h-9 w-full rounded-full border border-input bg-background pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <select
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              aria-label="Filter hero picker by category"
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
              ? "Upload designs on the Designs tab first."
              : "No designs match your search."}
          </p>
        ) : (
          <div className="mt-4 grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredGallery.map((img) => {
              const thumb = safeFeedThumbUrl(img.cloudinaryPublicId);
              const assignedSlot = otherSlotIds.get(img.id);
              const isSelectedHere = assignedSlot === activeSlot;
              const isTakenElsewhere = Boolean(
                assignedSlot && assignedSlot !== activeSlot
              );
              const slotNum =
                assignedSlot === "slot1Id"
                  ? "1"
                  : assignedSlot === "slot2Id"
                    ? "2"
                    : assignedSlot === "slot3Id"
                      ? "3"
                      : null;

              return (
                <button
                  key={img.id}
                  type="button"
                  disabled={saving || isTakenElsewhere}
                  onClick={() => assignSlot(activeSlot, img.id)}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-background p-2 text-left transition ${
                    isSelectedHere
                      ? "border-primary ring-2 ring-primary/25"
                      : isTakenElsewhere
                        ? "cursor-not-allowed border-border opacity-55"
                        : "border-border hover:border-muted-foreground/50"
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted">
                    {thumb && (
                      <img
                        src={thumb}
                        alt={img.title || "Design option"}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    )}
                    {isSelectedHere && (
                      <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                        <Check className="size-3" />
                      </span>
                    )}
                    {isTakenElsewhere && slotNum && (
                      <span className="absolute top-1.5 left-1.5 rounded-full bg-card/90 px-2 py-0.5 text-[10px] font-semibold text-foreground shadow-xs">
                        Hero #{slotNum}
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
    </section>
  );
}
