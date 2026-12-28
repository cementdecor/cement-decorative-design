import { CategoryChipLink } from "@/components/CategoryLinkHint";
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
            <CategoryChipLink
              href={`/category/${cat.slug}`}
              label={cat.name}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
