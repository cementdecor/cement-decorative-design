import { getCloudflareContext } from "@opennextjs/cloudflare";

type PagePurger = { purge(tags: string[]): Promise<void> };

/** Purges edge-cached public pages. A no-op outside the Worker runtime. */
export async function purgePages(tags: string[] = ["pages"]): Promise<void> {
  try {
    const { ctx } = getCloudflareContext();
    const exports = (ctx as unknown as { exports?: { CachedPages?: PagePurger } })
      .exports;
    await exports?.CachedPages?.purge(tags);
  } catch (error) {
    console.warn("Page cache purge failed:", error);
  }
}
