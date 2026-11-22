import { revalidateTag } from "next/cache";

/** Tags das leituras públicas cacheadas (`unstable_cache`, persistidas no R2 pelo OpenNext). */
export const CACHE_TAGS = {
  menu: "menu",
  storeConfig: "store-config",
  deliveryRules: "delivery-rules",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

/** Rede de segurança: mesmo sem invalidação, o dado expira neste prazo. */
export const CACHE_TTL_SECONDS = {
  menu: 300,
  storeConfig: 120,
  deliveryRules: 3600,
} as const;

/** Invalida as tags (sem repetir). Nunca lança: a mutação já foi gravada e o TTL cobre uma falha. */
export function revalidateStoreCache(...tags: CacheTag[]): void {
  for (const tag of new Set(tags)) {
    try {
      revalidateTag(tag);
    } catch (error) {
      console.warn(`[cache] revalidateTag("${tag}") falhou`, error);
    }
  }
}
