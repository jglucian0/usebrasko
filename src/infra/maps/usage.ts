import { and, eq, sql } from "drizzle-orm";

import { clampTiles, esriTileUrl, monthKey, pickMapProvider, type MapProvider } from "@/core/maps/provider";
import { db } from "@/infra/db";
import { mapUsage } from "@/infra/db/schema";
import { getTenantRef } from "@/infra/tenant/resolve";

/** Orçamento mensal de tiles da Esri (env). A cota gratuita é de 2 milhões; o padrão deixa folga. 0 desliga a Esri (só OSM). */
export function esriBudget(): number {
  const raw = process.env.ARCGIS_MONTHLY_TILE_BUDGET;
  if (raw === undefined || raw === "") return 1_500_000;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export type MapProviderInfo = { provider: MapProvider; tileUrl: string | null };

let cache: { at: number; month: string; info: MapProviderInfo } | null = null;
const CACHE_MS = 60_000;

/** Qual mapa usar agora. Qualquer falha na leitura do consumo cai para OSM (o lado gratuito). Resultado em cache por 1 min. */
export async function resolveMapProvider(now: Date = new Date()): Promise<MapProviderInfo> {
  const apiKey = process.env.ARCGIS_API_KEY;
  const month = monthKey(now);
  if (cache && cache.month === month && now.getTime() - cache.at < CACHE_MS) return cache.info;

  let info: MapProviderInfo = { provider: "osm", tileUrl: null };
  try {
    const budget = esriBudget();
    if (apiKey && budget > 0) {
      const ref = await getTenantRef();
      if (ref) {
        const [row] = await db
          .select({ tiles: mapUsage.tiles })
          .from(mapUsage)
          .where(and(eq(mapUsage.tenantId, ref.id), eq(mapUsage.month, month)))
          .limit(1);
        const provider = pickMapProvider({ hasKey: true, usedTiles: row?.tiles ?? 0, budgetTiles: budget });
        info = provider === "esri" ? { provider, tileUrl: esriTileUrl(apiKey) } : { provider: "osm", tileUrl: null };
      }
    }
  } catch (error) {
    console.error("[maps] falha ao ler o consumo; usando OSM:", error instanceof Error ? error.message : "erro");
  }
  cache = { at: now.getTime(), month, info };
  return info;
}

/** Soma os tiles que um navegador carregou da Esri (UPSERT atômico). Entrada limitada por chamada. */
export async function addMapTiles(rawTiles: unknown, now: Date = new Date()): Promise<void> {
  const tiles = clampTiles(rawTiles);
  if (tiles === 0) return;
  const ref = await getTenantRef();
  if (!ref) return;
  await db
    .insert(mapUsage)
    .values({ tenantId: ref.id, month: monthKey(now), tiles })
    .onConflictDoUpdate({ target: [mapUsage.tenantId, mapUsage.month], set: { tiles: sql`${mapUsage.tiles} + ${tiles}`, updatedAt: now } });
}
