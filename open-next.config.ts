import {
  defineCloudflareConfig,
  getCloudflareContext,
} from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";
import kvNextModeTagCache from "@opennextjs/cloudflare/overrides/tag-cache/kv-next-tag-cache";

const backgroundMemoryQueue = {
  name: memoryQueue.name,
  async send(msg: Parameters<typeof memoryQueue.send>[0]) {
    let ctx: ExecutionContext | undefined;
    try {
      ctx = getCloudflareContext().ctx;
    } catch {
      ctx = undefined;
    }
    const task = memoryQueue.send(msg).catch((err) => {
      console.error("Background revalidation failed:", err);
    });
    if (ctx?.waitUntil) {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};

export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(kvIncrementalCache, {
    mode: "long-lived",
    shouldLazilyUpdateOnCacheHit: false,
  }),
  tagCache: kvNextModeTagCache,
  queue: backgroundMemoryQueue,
  enableCacheInterception: true,
});
