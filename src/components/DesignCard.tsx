"use client";

import Link, { useLinkStatus } from "next/link";
import type { MouseEvent } from "react";
import { Heart, Layers, Loader2 } from "lucide-react";
import { useViewer } from "@/components/ViewerProvider";
import { setPendingDesignPreview } from "@/lib/design-preview-store";
import type { FeedImageItem } from "@/lib/feed";

interface DesignCardProps {
  item: FeedImageItem;
  hideCategoryLink?: boolean;
  priority?: boolean;
  onFavoriteToggled?: (item: FeedImageItem, favorited: boolean) => void;
}

/** Shows a spinner on the tapped card while the design page is loading. */
function CardPendingOverlay() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      role="status"
      aria-label="Loading design"
      className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30"
    >
      <Loader2 className="size-8 animate-spin text-white" />
    </span>
  );
}

export function DesignCard({
  item,
  hideCategoryLink = false,
  priority = false,
  onFavoriteToggled,
}: DesignCardProps) {
  const { isFavorited, toggleFavorite } = useViewer();
  const favorited = isFavorited(item.id);
  const displayTitle = item.title || "Untitled design";
  const designHref = `/design/${item.id}`;

  function handleDesignClick(e: MouseEvent<HTMLAnchorElement>) {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    setPendingDesignPreview(item);
  }

  async function handleHeartClick(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    const changed = await toggleFavorite(item.id);
    if (changed && onFavoriteToggled) {
      onFavoriteToggled(item, !favorited);
    }
  }

  return (
    <article className="group mb-5 break-inside-avoid sm:mb-6">
      <div
        className="relative w-full overflow-hidden rounded-xl bg-muted"
        style={{ aspectRatio: `${item.width} / ${item.height}` }}
      >
        <Link
          href={designHref}
          prefetch={false}
          onClick={handleDesignClick}
          className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={`View ${displayTitle}`}
        >
          {item.thumbUrl ? (
            <img
              src={item.thumbUrl}
              alt={
                item.title || `${item.categoryName} decorative cement design`
              }
              width={item.width}
              height={item.height}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#efefef] to-[#e3e1dc] p-4 text-center text-xs text-muted-foreground">
              Preview unavailable
            </div>
          )}
          <CardPendingOverlay />
        </Link>

        {item.slideCount > 1 && (
          <span
            aria-label={`${item.slideCount} photos`}
            className="pointer-events-none absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs"
          >
            <Layers className="size-3" />
            <span>{item.slideCount}</span>
          </span>
        )}

        <button
          type="button"
          onClick={handleHeartClick}
          aria-label={
            favorited
              ? `Remove ${displayTitle} from favorites`
              : `Save ${displayTitle} to favorites`
          }
          aria-pressed={favorited}
          className={`absolute top-2.5 right-2.5 z-10 hidden size-9 items-center justify-center rounded-full shadow-2xs transition focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(hover:hover)]:sm:inline-flex ${
            favorited
              ? "bg-card/95 text-destructive opacity-100 ring-1 ring-black/8"
              : "pointer-events-none bg-card/90 text-foreground opacity-0 backdrop-blur-xs hover:bg-card group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
          }`}
        >
          <Heart className={`size-4 ${favorited ? "fill-current" : ""}`} />
        </button>

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/[0.05]"
        />
      </div>

      <div className="px-1 pt-2.5 pb-1">
        <h3 className="font-sans text-sm leading-snug font-semibold tracking-normal text-foreground">
          <Link
            href={designHref}
            prefetch={false}
            onClick={handleDesignClick}
            className="transition hover:text-muted-foreground"
          >
            {displayTitle}
          </Link>
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {!hideCategoryLink && item.categorySlug ? (
            <Link
              href={`/category/${item.categorySlug}`}
              prefetch={false}
              className="transition hover:text-foreground"
            >
              {item.categoryName}
            </Link>
          ) : (
            <span>{item.categoryName}</span>
          )}
        </p>
      </div>
    </article>
  );
}
