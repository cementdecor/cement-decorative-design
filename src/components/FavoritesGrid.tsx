"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { DesignCard } from "@/components/DesignCard";
import { DetailModal } from "@/components/DetailModal";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useViewer } from "@/components/ViewerProvider";
import { safeFeedThumbUrl } from "@/lib/admin-helpers";
import type { FeedImageItem } from "@/lib/feed";
import { createClient } from "@/lib/supabase/client";

interface RawFavoriteImage {
  id: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  title: string;
  description: string;
  category_id: string;
  tags: string[] | null;
  created_at: string;
  is_featured?: boolean | null;
  design_images?: Array<{ count?: number | null }> | null;
  category:
    | { name: string; slug: string }
    | { name: string; slug: string }[]
    | null;
}

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function FavoritesGrid() {
  const { user, authLoaded, favoriteIds, isFavoritePending } = useViewer();
  const [selectedDesign, setSelectedDesign] = useState<FeedImageItem | null>(
    null,
  );
  const [items, setItems] = useState<FeedImageItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const itemsRef = useRef<FeedImageItem[]>(items);
  itemsRef.current = items;
  const loadedUserIdRef = useRef<string | null>(null);
  const attemptedFavoriteIdsRef = useRef<Set<string>>(new Set());

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!authLoaded || !userId) {
      loadedUserIdRef.current = null;
      attemptedFavoriteIdsRef.current = new Set();
      setItems([]);
      setLoadingItems(false);
      return;
    }

    const activeUserId: string = userId;
    const isUserChange = loadedUserIdRef.current !== activeUserId;

    if (!isUserChange) {
      const knownItemIds = new Set(itemsRef.current.map((item) => item.id));
      let hasSettledUnknownAddedId = false;
      for (const id of favoriteIds) {
        if (
          !knownItemIds.has(id) &&
          !attemptedFavoriteIdsRef.current.has(id) &&
          !isFavoritePending(id)
        ) {
          hasSettledUnknownAddedId = true;
          break;
        }
      }
      if (!hasSettledUnknownAddedId) {
        return;
      }
    } else {
      loadedUserIdRef.current = activeUserId;
      attemptedFavoriteIdsRef.current = new Set();
    }

    // Only mark non-pending IDs as attempted so optimistic favorites that have not
    // finished writing to Postgres are never permanently suppressed.
    const queriedSettledFavoriteIds: string[] = [];
    for (const id of favoriteIds) {
      if (!isFavoritePending(id)) {
        queriedSettledFavoriteIds.push(id);
      }
    }
    let cancelled = false;
    async function loadFavorites() {
      setLoadingItems(true);
      try {
        const supabase = createClient();
        const { data: rows, error } = await supabase
          .from("favorites")
          .select(
            "created_at, image:images!favorites_image_id_fkey(id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, is_featured, design_images(count), category:categories!images_category_id_fkey(name, slug))",
          )
          .eq("user_id", activeUserId)
          .order("created_at", { ascending: false })
          .limit(200);

        if (cancelled) return;
        if (!error && rows) {
          for (const id of queriedSettledFavoriteIds) {
            attemptedFavoriteIdsRef.current.add(id);
          }
          const mapped = (rows as Array<{ image: RawFavoriteImage | RawFavoriteImage[] | null }>)
            .map((row) => unwrapRelation(row.image))
            .filter((img): img is RawFavoriteImage => img !== null)
            .map((img): FeedImageItem => {
              const category = unwrapRelation(img.category);
              const rawCount = Array.isArray(img.design_images)
                ? Number(img.design_images[0]?.count ?? 0)
                : 0;
              const slideCount =
                Number.isFinite(rawCount) && rawCount > 0
                  ? Math.min(10, Math.trunc(rawCount))
                  : 1;
              return {
                id: img.id,
                cloudinaryPublicId: img.cloudinary_public_id,
                thumbUrl: safeFeedThumbUrl(img.cloudinary_public_id),
                width: img.width,
                height: img.height,
                title: img.title,
                description: img.description,
                categoryId: img.category_id,
                categoryName: category?.name ?? "Design",
                categorySlug: category?.slug ?? "",
                tags: img.tags ?? [],
                createdAt: img.created_at,
                isFeatured: Boolean(img.is_featured),
                slideCount,
              };
            });
          for (const item of mapped) {
            attemptedFavoriteIdsRef.current.add(item.id);
          }
          setItems(mapped);
        }
      } finally {
        if (!cancelled) {
          setLoadingItems(false);
        }
      }
    }

    loadFavorites();
    return () => {
      cancelled = true;
    };
  }, [authLoaded, userId, favoriteIds, isFavoritePending]);

  const visibleItems = useMemo(() => {
    if (!authLoaded || !user) return [];
    return items.filter((item) => favoriteIds.has(item.id));
  }, [authLoaded, favoriteIds, items, user]);

  if (!authLoaded || (user && loadingItems && items.length === 0)) {
    return (
      <div
        className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
        aria-busy="true"
        aria-label="Loading favorites"
      >
        {[0, 1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="aspect-[3/4] w-full animate-pulse rounded-xl bg-muted"
          />
        ))}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
        <Heart className="size-8 text-muted-foreground" />
        <h2 className="mt-4 font-display text-xl font-semibold text-foreground">
          Save designs you love
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
          Sign in with Google to collect ceiling, pillar, wall, mural, and
          elevation ideas across devices.
        </p>
        <div className="mt-6 w-full max-w-xs space-y-3">
          <GoogleSignInButton nextPath="/favorites" />
          <Link
            href="/"
            className="inline-flex h-10 w-full items-center justify-center rounded-full border border-input bg-background px-6 text-sm font-medium text-foreground transition hover:bg-accent"
          >
            Browse designs
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {visibleItems.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
          <Heart className="size-8 text-muted-foreground" />
          <h2 className="mt-4 font-display text-lg font-semibold text-foreground">
            Nothing saved yet
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tap the heart on any design to keep it here.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
          >
            Browse designs
          </Link>
        </div>
      ) : (
        <div className="mt-8">
          <h2 className="sr-only">Saved designs</h2>
          <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4">
            {visibleItems.map((item) => (
              <DesignCard
                key={item.id}
                item={item}
                onSelect={setSelectedDesign}
              />
            ))}
          </div>

          <p className="mt-8 text-center text-xs text-muted-foreground">
            {visibleItems.length} saved design
            {visibleItems.length === 1 ? "" : "s"}
          </p>
        </div>
      )}

      <DetailModal
        design={selectedDesign}
        onClose={() => setSelectedDesign(null)}
        onSelectDesign={setSelectedDesign}
      />
    </>
  );
}
