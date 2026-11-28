import { and, count, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { resolveAssistant, type AssistantIdentity } from "@/core/onboarding/assistant";
import { computeOnboarding, type OnboardingFacts, type OnboardingProgress } from "@/core/onboarding/progress";
import { computeWizard, resolveOnboardingState, type OnboardingState, type WizardFacts, type WizardProgress } from "@/core/onboarding/wizard";
import { db } from "@/infra/db";
import { isOnlinePaymentAvailable } from "@/infra/payments/tenant-account";
import { products, storeSettings, tenants } from "@/infra/db/schema";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache/cache-tags";

/** WhatsApp: credenciais no ambiente. Só confere presença; nunca expõe o valor. O Asaas é por loja (ver `loadBaseRows`). */
function whatsappConfigured(): boolean {
  const env = process.env;
  return Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

async function loadBaseRows(tenantId: string) {
  const [[settings], [{ active }], [tenant], asaasReady] = await Promise.all([
    db
      .select({
        address: storeSettings.address,
        deliveryRules: storeSettings.deliveryRules,
        openingHours: storeSettings.openingHours,
        printSettings: storeSettings.printSettings,
        onboarding: storeSettings.onboarding,
      })
      .from(storeSettings)
      .where(eq(storeSettings.tenantId, tenantId))
      .limit(1),
    db.select({ active: count() }).from(products).where(and(eq(products.tenantId, tenantId), eq(products.isAvailable, true))),
    db.select({ name: tenants.name, phoneWhatsapp: tenants.phoneWhatsapp }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    /* Conta Asaas da PRÓPRIA loja (ou a do ambiente, na loja original). Nunca lança. */
    isOnlinePaymentAvailable(tenantId),
  ]);
  return { settings, active, tenant, asaasReady };
}

function toFacts(rows: Awaited<ReturnType<typeof loadBaseRows>>): { facts: OnboardingFacts; wizard: WizardFacts; state: OnboardingState } {
  const { settings, active, tenant, asaasReady } = rows;
  const state = resolveOnboardingState(settings?.onboarding);
  const conn = { asaas: asaasReady, whatsapp: whatsappConfigured() };
  const rules = settings?.deliveryRules ?? null;
  const facts: OnboardingFacts = {
    hasAddress: Boolean(settings?.address?.trim()),
    deliveryRulesSaved: Boolean(rules && rules.bands.length > 0),
    openingHours: settings?.openingHours ?? null,
    activeProducts: active,
    paymentOrWhatsappConnected: conn.asaas || conn.whatsapp,
    printReviewed: settings?.printSettings != null,
    pickupOnly: state.deliveryMode === "PICKUP_ONLY",
    paymentOnDelivery: state.paymentOnDelivery,
  };
  const wizard: WizardFacts = {
    ...facts,
    name: tenant?.name,
    phoneWhatsapp: tenant?.phoneWhatsapp,
    pinConfirmed: typeof rules?.baseLatitude === "number" && typeof rules?.baseLongitude === "number",
    deliveryMode: state.deliveryMode,
    paymentOnDelivery: state.paymentOnDelivery,
    printChoice: state.printChoice,
    asaasConfigured: conn.asaas,
    whatsappConfigured: conn.whatsapp,
  };
  return { facts, wizard, state };
}

/**
 * Progresso do "Loja pronta para vender". Cache curto (10 min, nas tags de config e cardápio): o checklist só aparece
 * em /admin/pedidos e não pode abrir o Neon por conta própria a cada visita.
 */
export function getCachedOnboarding(tenantId: string): Promise<OnboardingProgress> {
  return unstable_cache(async () => computeOnboarding(toFacts(await loadBaseRows(tenantId)).facts), ["onboarding", tenantId], {
    tags: [CACHE_TAGS.storeConfig, CACHE_TAGS.menu, CACHE_TAGS.deliveryRules],
    revalidate: 600,
  })();
}

/** Estado do roteiro guiado + identidade da assistente, sempre do banco (a tela do roteiro é do dono e é dinâmica). */
export async function loadWizard(tenantId: string): Promise<{ progress: WizardProgress; wizard: WizardFacts; state: OnboardingState; assistant: AssistantIdentity }> {
  const rows = await loadBaseRows(tenantId);
  const { wizard, state } = toFacts(rows);
  const [row] = await db.select({ assistant: storeSettings.assistant }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
  return { progress: computeWizard(wizard), wizard, state, assistant: resolveAssistant(row?.assistant) };
}

export type OnboardingGate = { state: OnboardingState; assistant: AssistantIdentity };

/**
 * Estado da ativação e assistente para a porta de entrada (/admin e /admin/pedidos) e para os guias dos módulos.
 * Cache na tag `store-config`: é invalidado junto com as demais configurações da loja, então navegar pelo painel
 * não abre o Neon só para isto. Quem chama trata a falha (sem estado = não redireciona e não mostra guia).
 */
export function getCachedOnboardingGate(tenantId: string): Promise<OnboardingGate> {
  return unstable_cache(
    async (): Promise<OnboardingGate> => {
      const [row] = await db
        .select({ onboarding: storeSettings.onboarding, assistant: storeSettings.assistant })
        .from(storeSettings)
        .where(eq(storeSettings.tenantId, tenantId))
        .limit(1);
      /* Sem registro de configurações a loja é nova: ativação pendente. */
      return { state: resolveOnboardingState(row?.onboarding), assistant: resolveAssistant(row?.assistant) };
    },
    ["onboarding-gate", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.storeConfig },
  )();
}

/** Versão que nunca lança: erro de leitura = null (não bloqueia o painel por causa de uma falha). */
export async function getOnboardingGateOrNull(tenantId: string): Promise<OnboardingGate | null> {
  try {
    return await getCachedOnboardingGate(tenantId);
  } catch (error) {
    console.warn("[onboarding] leitura do estado falhou", error);
    return null;
  }
}

/** A loja atende só retirada? Lido direto no checkout (que já abre o banco); sem estado = não. */
export async function isPickupOnly(tenantId: string): Promise<boolean> {
  const [row] = await db.select({ onboarding: storeSettings.onboarding }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
  return resolveOnboardingState(row?.onboarding).deliveryMode === "PICKUP_ONLY";
}
