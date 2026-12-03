import { eq, max } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { db } from "@/infra/db";
import { categories, products, storeSettings, tenants } from "@/infra/db/schema";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache/cache-tags";

/** Última alteração da loja ou do cardápio (data ISO), para o `lastModified` do sitemap. */
export async function loadContentUpdatedAt(tenantId: string): Promise<string | null> {
  const rows = await Promise.all([
    db.select({ at: max(tenants.updatedAt) }).from(tenants).where(eq(tenants.id, tenantId)),
    db.select({ at: max(storeSettings.updatedAt) }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)),
    db.select({ at: max(categories.updatedAt) }).from(categories).where(eq(categories.tenantId, tenantId)),
    db.select({ at: max(products.updatedAt) }).from(products).where(eq(products.tenantId, tenantId)),
  ]);
  const times = rows.flatMap(([row]) => (row?.at ? [new Date(row.at).getTime()] : []));
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/** Em cache (tags de cardápio e de configuração): alterou a loja, a data muda; rastreador não consulta o banco. */
export async function getContentUpdatedAt(tenantId: string): Promise<Date | undefined> {
  const iso = await unstable_cache(() => loadContentUpdatedAt(tenantId), ["seo-content-updated-at", tenantId], {
    tags: [CACHE_TAGS.menu, CACHE_TAGS.storeConfig],
    revalidate: CACHE_TTL_SECONDS.menu,
  })().catch(() => null);
  return iso ? new Date(iso) : undefined;
}
