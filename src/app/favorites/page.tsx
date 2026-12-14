import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { FavoritesGrid } from "@/components/FavoritesGrid";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { safeFeedThumbUrl } from "@/lib/admin-helpers";
import type { FeedImageItem } from "@/lib/feed";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your favorites",
  robots: {
    index: false,
    follow: false,
  },
};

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
  category:
    | { name: string; slug: string }
    | { name: string; slug: string }[]
    | null;
}

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function FavoritesPage() {
  const isConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  let isSignedIn = false;
  let items: FeedImageItem[] = [];

  if (isConfigured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isSignedIn = true;
      const { data: rows, error } = await supabase
        .from("favorites")
        .select(
          "created_at, image:images!favorites_image_id_fkey(id, cloudinary_public_id, width, height, title, description, category_id, tags, created_at, category:categories!images_category_id_fkey(name, slug))"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(200);

      if (!error && rows) {
        items = rows
          .map((row) =>
            unwrapRelation(row.image as RawFavoriteImage | RawFavoriteImage[] | null)
          )
          .filter((img): img is RawFavoriteImage => img !== null)
          .map((img) => {
            const category = unwrapRelation(img.category);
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
            };
          });
      }
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-foreground sm:text-4xl">
            Your favorites
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {isSignedIn
              ? "Designs you saved for inspiration and project planning."
              : "Sign in with Google to save your favorite cement designs across devices."}
          </p>
        </div>

        {isSignedIn && (
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            Browse more designs
          </Link>
        )}
      </div>

      {isSignedIn ? (
        <FavoritesGrid initialItems={items} />
      ) : (
        <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
          <Heart className="size-8 text-muted-foreground" />
          <h2 className="mt-4 font-display text-xl font-semibold text-foreground">
            Save designs you love
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
            Sign in with Google to collect ceiling, pillar, wall, mural, and
            elevation ideas in one place.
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
      )}
    </main>
  );
}
