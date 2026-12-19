import Link from "next/link";
import type { FeedCategory } from "@/lib/feed";

interface CategoryCarouselProps {
  categories: FeedCategory[];
}

export function CategoryCarousel({ categories }: CategoryCarouselProps) {
  if (categories.length === 0) return null;

  return (
    <section
      id="categories"
      aria-labelledby="browse-by-type-heading"
      className="scroll-mt-32 md:scroll-mt-24"
    >
      <h2
        id="browse-by-type-heading"
        className="mb-5 font-display text-2xl font-semibold text-foreground sm:text-3xl"
      >
        Browse by type
      </h2>

      <ul className="flex flex-wrap gap-2.5 sm:gap-3">
        {categories.map((cat) => (
          <li key={cat.id}>
            <Link
              href={`/category/${cat.slug}`}
              prefetch={false}
              className="inline-flex min-h-10 items-center rounded-full border border-border bg-card px-5 py-2 text-sm font-medium text-foreground shadow-2xs transition hover:border-foreground/25 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98]"
            >
              {cat.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
