import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";

export const metadata: Metadata = {
  title: "Your favorites",
};

export default function FavoritesPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-foreground sm:text-4xl">
        Your favorites
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Sign in with Google to save your favorite cement designs across devices (coming in Phase 6).
      </p>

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
    </main>
  );
}
