import type { Metadata } from "next";
import Link from "next/link";
import { FavoritesGrid } from "@/components/FavoritesGrid";

export const metadata: Metadata = {
  title: "Your favorites",
  robots: {
    index: false,
    follow: false,
  },
};

export default function FavoritesPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-foreground sm:text-4xl">
            Your favorites
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Designs saved to your account for inspiration and project planning.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
        >
          Browse more designs
        </Link>
      </div>

      <FavoritesGrid />
    </main>
  );
}
