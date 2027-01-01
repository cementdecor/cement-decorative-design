"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { setPendingDesignPreview } from "@/lib/design-preview-store";
import type { FeedImageItem } from "@/lib/feed";

interface DesignPreviewLinkProps {
  item: FeedImageItem;
  className?: string;
  children: ReactNode;
}

/**
 * Triggers InstantDesignPreview immediately on plain left-click while keeping
 * standard Next.js <Link> behavior for modified or middle clicks.
 */
export function DesignPreviewLink({
  item,
  className,
  children,
}: DesignPreviewLinkProps) {
  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    setPendingDesignPreview(item);
  }

  return (
    <Link
      href={`/design/${item.id}`}
      prefetch={false}
      onClick={handleClick}
      className={className}
    >
      {children}
    </Link>
  );
}
