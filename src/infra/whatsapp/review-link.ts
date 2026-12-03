/** Link de avaliação no Google de UMA loja: sai da página de links dela (a mesma que o dono edita no painel). */
import { eq } from "drizzle-orm";

import { findReviewUrl, resolveStoreLinks, storeLinksPage } from "@/core/store/links-page";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";

export async function loadReviewUrl(tenantId: string): Promise<string | null> {
  const [[tenant], settings] = await Promise.all([
    db.select({ slug: tenants.slug, phone: tenants.phoneWhatsapp }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    loadStoreSettings(tenantId),
  ]);
  if (!tenant) return null;
  const page = storeLinksPage(settings?.linksPage, { flagship: isPassportBrand(tenant.slug), phone: tenant.phone, address: settings?.address, instagramUrl: null });
  /* Referências dinâmicas (WhatsApp, mapa) não são links de avaliação: saem antes da busca. */
  return findReviewUrl(resolveStoreLinks(page.links, { phone: null, mapsQuery: "", hasPhysicalAddress: false }));
}
