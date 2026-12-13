export default function DesignLoading() {
  return (
    <main
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12"
      aria-busy="true"
      aria-label="Loading design details"
    >
      <div className="mb-6 h-5 w-44 animate-pulse rounded-full bg-muted" />

      <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,1fr)]">
        <div className="flex min-h-[420px] items-center justify-center bg-secondary/45 p-6">
          <div className="aspect-[4/5] w-full max-w-md animate-pulse rounded-xl bg-muted" />
        </div>

        <div className="space-y-6 border-t border-border p-6 lg:border-t-0 lg:border-l">
          <div className="flex gap-2">
            <div className="h-9 w-24 animate-pulse rounded-full bg-muted" />
            <div className="h-9 w-28 animate-pulse rounded-full bg-muted" />
            <div className="h-9 w-24 animate-pulse rounded-full bg-muted" />
          </div>
          <div className="space-y-3">
            <div className="h-5 w-28 animate-pulse rounded-full bg-muted" />
            <div className="h-8 w-3/4 animate-pulse rounded-xl bg-muted" />
            <div className="h-16 w-full animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="h-28 w-full animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </main>
  );
}
