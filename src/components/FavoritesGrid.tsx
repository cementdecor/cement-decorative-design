"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { DesignCard } from "@/components/DesignCard";
import { DetailModal } from "@/components/DetailModal";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useViewer } from "@/components/ViewerProvider";
import type { FeedImageItem } from "@/lib/feed";

interface FavoritesGridProps {
  initialItems: FeedImageItem[];
}

export function FavoritesGrid({ initialItems }: FavoritesGridProps) {
  const router = useRouter();
  const { user, authLoaded, favoriteIds } = useViewer();
  const [selectedDesign, setSelectedDesign] = useState<FeedImageItem | null>(
    null
  );
  const lastRefreshedCountRef = useRef<number | null>(null);

  // If /favorites was prefetched or restored via bfcache after favoriting elsewhere,
  // refresh once so newly saved items appear without requiring a manual reload.
  useEffect(() => {
    if (!authLoaded || !user) return;
    const initialIds = new Set(initialItems.map((i) => i.id));
    let hasMissingFavorite = false;
    for (const id of favoriteIds) {
      if (!initialIds.has(id)) {
        hasMissingFavorite = true;
        break;
      }
    }

    if (
      hasMissingFavorite &&
      lastRefreshedCountRef.current !== favoriteIds.size
    ) {
      lastRefreshedCountRef.current = favoriteIds.size;
      router.refresh();
    }
  }, [authLoaded, favoriteIds, initialItems, router, user]);

  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        router.refresh();
      }
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [router]);

  const visibleItems = useMemo(() => {
    if (!authLoaded) return initialItems;
    if (!user) return [];
    return initialItems.filter((item) => favoriteIds.has(item.id));
  }, [authLoaded, favoriteIds, initialItems, user]);

  if (authLoaded && !user) {
    return (
      <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
        <Heart className="size-8 text-muted-foreground" />
        <h2 className="mt-4 font-display text-xl font-semibold text-foreground">
          Sign in to view your favorites
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
          Your saved designs stay synced to your Google account across devices.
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
