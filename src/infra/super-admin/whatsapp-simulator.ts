import { eq } from "drizzle-orm";

import { deliveryAreaFor } from "@/core/delivery/area";
import { buildBotBrand } from "@/core/store/bot-brand";
import { summarizeOpeningHours } from "@/core/store/hours-summary";
import { isPassportBrand, PASSPORT_CANONICAL_URL } from "@/core/themes/passport-travel/identity";
import { db } from "@/infra/db";
import { loadCatalog } from "@/infra/db/queries";
import { tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { tenantBaseUrl } from "@/infra/whatsapp/channel";
import { greetingForHour } from "@/infra/whatsapp/greeting";
import { buildSimulation, type Simulation, type SimulationInput } from "@/infra/whatsapp/simulation";
import { describeStoreStatus } from "@/infra/whatsapp/store-context";

export type StoreSimulation = { store: SimulationInput["store"]; attendant: string; simulation: Simulation };

/** Lê os dados atuais de uma loja (só leitura) e monta a conversa simulada. Nunca lê o telefone interno do dono. */
export async function loadStoreSimulation(tenantId: string, now: Date = new Date()): Promise<StoreSimulation | null> {
  const [tenant] = await db
    .select({
      name: tenants.name,
      slug: tenants.slug,
      niche: tenants.niche,
      phone: tenants.phoneWhatsapp,
      loyaltyProgramName: tenants.loyaltyProgramName,
      loyaltyUnitLabel: tenants.loyaltyUnitLabel,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const settings = tenant ? await loadStoreSettings(tenantId) : null;
  if (!tenant || !settings) return null;

  const flagship = isPassportBrand(tenant.slug);
  const [categories, baseUrl] = await Promise.all([loadCatalog(tenantId), tenantBaseUrl(tenantId)]);
  const brand = buildBotBrand({
    name: tenant.name,
    flagship,
    niche: tenant.niche,
    city: settings.deliveryRules.city,
    storePhrase: settings.botMessages.storePhrase,
    loyalty: { programName: tenant.loyaltyProgramName, unitLabel: tenant.loyaltyUnitLabel },
  });
  const fallbackUrl = flagship ? process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || PASSPORT_CANONICAL_URL : "https://endereco-da-loja-nao-configurado";
  const store: SimulationInput["store"] = {
    name: tenant.name,
    storePhrase: settings.botMessages.storePhrase,
    baseUrl: baseUrl ?? fallbackUrl,
    publicPhone: tenant.phone,
    address: settings.hasPhysicalAddress ? settings.address : null,
    pickup: settings.hasPhysicalAddress,
    statusText: describeStoreStatus(settings, now),
    hoursLines: summarizeOpeningHours(settings.openingHours),
  };
  const attendant = settings.botMessages.attendantName?.trim() || "Malu";
  return {
    store,
    attendant,
    simulation: buildSimulation({
      store,
      brand,
      attendant,
      emojis: settings.botPersona.emojis,
      greeting: greetingForHour(now),
      categories,
      area: deliveryAreaFor(flagship, settings.deliveryRules),
      estimatedMinutes: settings.estimatedDeliveryMinutes,
    }),
  };
}
