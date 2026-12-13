const SKELETON_CARDS = [
  "aspect-[4/3]",
  "aspect-[3/4]",
  "aspect-square",
  "aspect-[4/5]",
  "aspect-[5/4]",
  "aspect-[3/4]",
  "aspect-[4/5]",
  "aspect-square",
];

export default function CategoryLoading() {
  return (
    <main
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14"
      aria-busy="true"
      aria-label="Loading category designs"
    >
      {/* Back link skeleton */}
      <div className="h-5 w-24 animate-pulse rounded-full bg-muted" />

      {/* Title & count skeleton */}
      <div className="mt-4 space-y-3">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-muted sm:h-12 sm:w-80" />
        <div className="h-4 w-52 animate-pulse rounded-full bg-muted" />
      </div>

      {/* Category pill bar skeleton */}
      <div className="mt-6 flex gap-2 overflow-hidden pb-1">
        <div className="h-8 w-24 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="h-8 w-32 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="h-8 w-28 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="h-8 w-28 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="h-8 w-24 shrink-0 animate-pulse rounded-full bg-muted" />
      </div>

      {/* Masonry grid skeleton */}
      <section className="mt-8">
        <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4">
          {SKELETON_CARDS.map((aspectClass, index) => (
            <div key={index} className="mb-5 break-inside-avoid sm:mb-6">
              <div
                className={`w-full ${aspectClass} animate-pulse rounded-xl bg-muted`}
              />
              <div className="space-y-1.5 px-1 pt-2.5 pb-1">
                <div className="h-4 w-3/4 animate-pulse rounded-md bg-muted" />
                <div className="h-3 w-1/2 animate-pulse rounded-md bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
