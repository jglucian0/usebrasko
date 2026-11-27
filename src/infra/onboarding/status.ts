import { and, count, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { computeOnboarding, type OnboardingFacts, type OnboardingProgress } from "@/core/onboarding/progress";
import { db } from "@/infra/db";
import { products, storeSettings } from "@/infra/db/schema";
import { CACHE_TAGS } from "@/lib/cache/cache-tags";

/** Asaas (Pix) ou WhatsApp com as credenciais no ambiente. Só confere presença; nunca expõe o valor. */
function connectionsConfigured(): boolean {
  const env = process.env;
  const asaas = Boolean(env.ASAAS_API_KEY);
  const whatsapp = Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
  return asaas || whatsapp;
}

async function loadFacts(tenantId: string): Promise<OnboardingFacts> {
  const [[settings], [{ active }]] = await Promise.all([
    db
      .select({
        address: storeSettings.address,
        deliveryRules: storeSettings.deliveryRules,
        openingHours: storeSettings.openingHours,
        printSettings: storeSettings.printSettings,
      })
      .from(storeSettings)
      .where(eq(storeSettings.tenantId, tenantId))
      .limit(1),
    db.select({ active: count() }).from(products).where(and(eq(products.tenantId, tenantId), eq(products.isAvailable, true))),
  ]);
  return {
    hasAddress: Boolean(settings?.address?.trim()),
    deliveryRulesSaved: Boolean(settings?.deliveryRules && settings.deliveryRules.bands.length > 0),
    openingHours: settings?.openingHours ?? null,
    activeProducts: active,
    paymentOrWhatsappConnected: connectionsConfigured(),
    printReviewed: settings?.printSettings != null,
  };
}

/**
 * Progresso do "Loja pronta para vender". Cache curto (10 min, nas tags de config e cardápio): o checklist só aparece
 * em /admin/pedidos e não pode abrir o Neon por conta própria a cada visita.
 */
export function getCachedOnboarding(tenantId: string): Promise<OnboardingProgress> {
  return unstable_cache(async () => computeOnboarding(await loadFacts(tenantId)), ["onboarding", tenantId], {
    tags: [CACHE_TAGS.storeConfig, CACHE_TAGS.menu, CACHE_TAGS.deliveryRules],
    revalidate: 600,
  })();
}
