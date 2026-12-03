import { eq } from "drizzle-orm";

import { resolveStorePhrase } from "@/core/store/bot-brand";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

/** Como as mensagens automáticas citam a loja: a frase com "do/da/de", o nome e o nicho. */
export type StoreVoice = { phrase: string; name: string | null; niche: string | null; flagship: boolean; /** Unidade do programa de fidelidade ("milhas", "pontos"). */ loyaltyUnit: string };

/** Lê o nome, o nicho e a frase da loja ("do Passaporte Burguer", "de Divino Burguer") para os modelos de WhatsApp. */
export async function loadStoreVoice(tenantId: string): Promise<StoreVoice> {
  const [[tenant], settings] = await Promise.all([
    db.select({ name: tenants.name, slug: tenants.slug, niche: tenants.niche, unit: tenants.loyaltyUnitLabel }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    loadStoreSettings(tenantId),
  ]);
  const flagship = isPassportBrand(tenant?.slug);
  const name = tenant?.name?.trim() || null;
  return {
    phrase: resolveStorePhrase({ custom: settings?.botMessages.storePhrase, name, flagship }),
    name,
    niche: tenant?.niche ?? null,
    flagship,
    loyaltyUnit: flagship ? "milhas" : tenant?.unit?.trim() || "pontos",
  };
}
