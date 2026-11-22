import { revalidateTag } from "next/cache";

/** Tags das leituras públicas cacheadas (`unstable_cache`, persistidas no R2 pelo OpenNext). */
export const CACHE_TAGS = {
  menu: "menu",
  storeConfig: "store-config",
  deliveryRules: "delivery-rules",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

/**
 * Rede de segurança: mesmo sem invalidação, o dado expira neste prazo. Com a invalidação por tag funcionando, o
 * prazo só decide quantas vezes por dia um acesso reabre o Neon (cada reabertura fora do expediente custa ~5 min
 * de compute), por isso é longo.
 */
export const CACHE_TTL_SECONDS = {
  menu: 14_400,
  storeConfig: 14_400,
  deliveryRules: 43_200,
  /** Horário de funcionamento lido pelos crons/health: 1 consulta por dia no máximo. */
  operatingSchedule: 86_400,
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
