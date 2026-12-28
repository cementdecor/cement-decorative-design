"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";

export function CategoryPendingOverlay() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 rounded-full bg-foreground/8 transition-opacity duration-150 ${
        pending ? "animate-pulse opacity-100" : "opacity-0"
      }`}
    />
  );
}

interface CategoryChipLinkProps {
  href: string;
  label: string;
}

export function CategoryChipLink({ href, label }: CategoryChipLinkProps) {
  const router = useRouter();
  const prefetchedRef = useRef(false);

  function handlePrefetch() {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;
    router.prefetch(href);
  }

  return (
    <Link
      href={href}
      prefetch={false}
      onPointerEnter={handlePrefetch}
      onTouchStart={handlePrefetch}
      className="relative inline-flex min-h-10 items-center overflow-hidden rounded-full border border-border bg-card px-5 py-2 text-sm font-medium text-foreground shadow-2xs transition hover:border-foreground/25 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98]"
    >
      <span className="relative z-10">{label}</span>
      <CategoryPendingOverlay />
    </Link>
  );
}
