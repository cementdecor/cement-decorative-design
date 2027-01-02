import { getCloudflareContext } from "@opennextjs/cloudflare";

type EntrypointPurger = { purge(tags: string[]): Promise<void> };

type WorkerExports = {
  CachedPages?: EntrypointPurger;
  PublicApi?: EntrypointPurger;
};

/** Purges edge-cached public pages. A no-op outside the Worker runtime. */
export async function purgePages(tags: string[] = ["pages"]): Promise<void> {
  try {
    const { ctx } = getCloudflareContext();
    const exports = (ctx as unknown as { exports?: WorkerExports }).exports;
    await exports?.CachedPages?.purge(tags);
  } catch (error) {
    console.warn("Page cache purge failed:", error);
  }
}

/** Purges edge-cached PublicApi responses. A no-op outside the Worker runtime. */
export async function purgePublicApi(tags: string[] = ["api"]): Promise<void> {
  try {
    const { ctx } = getCloudflareContext();
    const exports = (ctx as unknown as { exports?: WorkerExports }).exports;
    await exports?.PublicApi?.purge(tags);
  } catch (error) {
    console.warn("PublicApi cache purge failed:", error);
  }
}
