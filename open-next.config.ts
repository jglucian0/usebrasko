import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import doShardedTagCache from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

// Cache do Next (unstable_cache) guardado no R2; as tags (revalidateTag) ficam num Durable Object,
// senão a invalidação do admin não chega ao cache e o cardápio só atualizaria no fim do TTL.
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  tagCache: doShardedTagCache({ baseShardSize: 4 }),
});
