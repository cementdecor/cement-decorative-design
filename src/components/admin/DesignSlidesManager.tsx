"use client";

import { useState, type DragEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Star,
  Trash2,
} from "lucide-react";
import { MAX_SLIDES_PER_DESIGN } from "@/lib/admin-helpers";

export interface ManagedSlideItem {
  key: string;
  previewUrl: string | null;
  label?: string;
}

interface DesignSlidesManagerProps {
  slides: ManagedSlideItem[];
  disabled?: boolean;
  /** Disable removing the final remaining slide (for persisted designs in Edit modal). */
  disableRemoveLast?: boolean;
  onReorder: (nextKeys: string[]) => void;
  onRemove: (key: string) => void;
}

export function DesignSlidesManager({
  slides,
  disabled = false,
  disableRemoveLast = false,
  onReorder,
  onRemove,
}: DesignSlidesManagerProps) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  function moveSlide(fromIndex: number, toIndex: number) {
    if (
      disabled ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= slides.length ||
      toIndex >= slides.length
    ) {
      return;
    }

    const next = slides.map((s) => s.key);
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    onReorder(next);
  }

  function handleDragStart(e: DragEvent<HTMLDivElement>, key: string) {
    if (disabled) {
      e.preventDefault();
      return;
    }
    setDragKey(key);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", key);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>, targetKey: string) {
    if (disabled || !dragKey || dragKey === targetKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverKey !== targetKey) {
      setDragOverKey(targetKey);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>, targetKey: string) {
    e.preventDefault();
    const sourceKey = dragKey || e.dataTransfer.getData("text/plain");
    setDragKey(null);
    setDragOverKey(null);

    if (disabled || !sourceKey || sourceKey === targetKey) return;
    const fromIndex = slides.findIndex((s) => s.key === sourceKey);
    const toIndex = slides.findIndex((s) => s.key === targetKey);
    moveSlide(fromIndex, toIndex);
  }

  function handleDragEnd() {
    setDragKey(null);
    setDragOverKey(null);
  }

  const removeDisabled =
    disabled || (disableRemoveLast && slides.length <= 1);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-foreground">
          {slides.length} / {MAX_SLIDES_PER_DESIGN} photos
        </span>
        {slides.length > 1 && (
          <span className="text-[11px] text-muted-foreground">
            Drag or use arrows to reorder · Slide #1 is Primary
          </span>
        )}
      </div>

      {slides.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {slides.map((slide, index) => {
            const isPrimary = index === 0;
            const isDragging = dragKey === slide.key;
            const isDragOver = dragOverKey === slide.key;

            return (
              <div
                key={slide.key}
                draggable={!disabled && slides.length > 1}
                onDragStart={(e) => handleDragStart(e, slide.key)}
                onDragOver={(e) => handleDragOver(e, slide.key)}
                onDragLeave={() => {
                  if (dragOverKey === slide.key) setDragOverKey(null);
                }}
                onDrop={(e) => handleDrop(e, slide.key)}
                onDragEnd={handleDragEnd}
                className={`group flex flex-col overflow-hidden rounded-xl border bg-background transition ${
                  isDragOver
                    ? "border-primary ring-2 ring-primary/25"
                    : isPrimary
                      ? "border-primary/60"
                      : "border-border"
                } ${isDragging ? "opacity-50" : "opacity-100"}`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
                  {slide.previewUrl ? (
                    <img
                      src={slide.previewUrl}
                      alt={slide.label || `Slide ${index + 1}`}
                      draggable={false}
                      className="h-full w-full object-contain bg-muted/40"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[11px] text-muted-foreground">
                      No preview
                    </div>
                  )}

                  <span
                    className={`absolute top-1.5 left-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-xs ${
                      isPrimary
                        ? "bg-primary text-primary-foreground"
                        : "bg-card/90 text-foreground backdrop-blur-xs"
                    }`}
                  >
                    {isPrimary ? "Primary" : `#${index + 1}`}
                  </span>
                </div>

                {/* Always-visible controls for mobile, touch & keyboard */}
                <div className="flex items-center justify-between gap-1 border-t border-border bg-card px-1.5 py-1.5">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => moveSlide(index, index - 1)}
                      disabled={disabled || index === 0}
                      aria-label={`Move photo ${index + 1} left`}
                      title="Move left"
                      className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-background text-foreground transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowLeft className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlide(index, index + 1)}
                      disabled={disabled || index === slides.length - 1}
                      aria-label={`Move photo ${index + 1} right`}
                      title="Move right"
                      className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-background text-foreground transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowRight className="size-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {!isPrimary && (
                      <button
                        type="button"
                        onClick={() => moveSlide(index, 0)}
                        disabled={disabled}
                        aria-label={`Make photo ${index + 1} primary`}
                        title="Make primary"
                        className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-background text-foreground transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Star className="size-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemove(slide.key)}
                      disabled={removeDisabled}
                      aria-label={`Remove photo ${index + 1}`}
                      title={
                        disableRemoveLast && slides.length <= 1
                          ? "At least one photo is required"
                          : "Remove photo"
                      }
                      className="inline-flex size-6 items-center justify-center rounded-md border border-destructive/30 bg-destructive/8 text-destructive transition hover:bg-destructive/15 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-45"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
