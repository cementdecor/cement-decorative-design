"use client";

import type { FeedImageItem } from "@/lib/feed";

type PreviewListener = (item: FeedImageItem | null) => void;

let pendingPreview: FeedImageItem | null = null;
const listeners = new Set<PreviewListener>();

function emit() {
  for (const listener of listeners) {
    listener(pendingPreview);
  }
}

export function getPendingDesignPreview(): FeedImageItem | null {
  return pendingPreview;
}

export function setPendingDesignPreview(item: FeedImageItem): void {
  pendingPreview = item;
  emit();
}

export function clearPendingDesignPreview(designId?: string): void {
  if (!pendingPreview) return;
  if (designId && pendingPreview.id !== designId) return;
  pendingPreview = null;
  emit();
}

export function subscribePendingDesignPreview(
  listener: PreviewListener
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
