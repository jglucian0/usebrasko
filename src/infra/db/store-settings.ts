import { eq } from "drizzle-orm";

import { db } from "./index";
import { resolveKnowledge, type KnowledgeEntry } from "@/core/store/bot-knowledge";
import { resolveBotMessages, type BotMessages } from "@/core/store/bot-messages";
import { resolvePersona, type BotPersona } from "@/core/store/bot-persona";
import { resolveDeliveryRules } from "@/core/store/delivery-rules";
import { resolvePrintSettings, type PrintSettings } from "@/core/store/print-settings";

import { storeSettings, tenants, type DeliveryRules, type OpeningHours } from "./schema";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

export type StoreSettingsRow = {
  /** Endereço único da loja (rodapé, /links, retirada e origem do frete). */
  address: string | null;
  /** false = só delivery: o endereço fica interno e não há retirada no balcão. */
  hasPhysicalAddress: boolean;
  deliveryRules: DeliveryRules;
  /** Loja suspensa pelo operador: `isOpenOverride` já vem `false` (fechada) para todo o sistema. */
  suspended: boolean;
  isOpenOverride: boolean | null;
  autoAcceptOrders: boolean;
  estimatedDeliveryMinutes: number;
  openingHours: OpeningHours;
  botMessages: BotMessages;
  botKnowledge: KnowledgeEntry[];
  botPersona: BotPersona;
  printSettings: PrintSettings;
  /** Página de links crua do banco (use resolveLinksPage). */
  linksPage: unknown;
};

/** Lê (sem cache) as configurações do tenant; cria o registro a partir de `tenants` se ainda não existir. */
export async function loadStoreSettings(tenantId: string): Promise<StoreSettingsRow | null> {
  const select = () =>
    db
      .select({
        tenantStatus: tenants.status,
        isOpenOverride: storeSettings.isOpenOverride,
        autoAcceptOrders: storeSettings.autoAcceptOrders,
        estimatedDeliveryMinutes: storeSettings.estimatedDeliveryMinutes,
        openingHours: storeSettings.openingHours,
        address: storeSettings.address,
        hasPhysicalAddress: storeSettings.hasPhysicalAddress,
        deliveryRules: storeSettings.deliveryRules,
        botMessages: storeSettings.botMessages,
        botKnowledge: storeSettings.botKnowledge,
        botPersona: storeSettings.botPersona,
        printSettings: storeSettings.printSettings,
        linksPage: storeSettings.linksPage,
      })
      .from(storeSettings)
      .innerJoin(tenants, eq(tenants.id, storeSettings.tenantId))
      .where(eq(storeSettings.tenantId, tenantId))
      .limit(1);

  /* Só quando a loja ainda não salvou regras é preciso saber de quem é o padrão. */
  async function rulesFor(stored: DeliveryRules | null): Promise<DeliveryRules> {
    if (stored) return stored;
    const [tenant] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    return resolveDeliveryRules(null, isPassportBrand(tenant?.slug));
  }

  const normalize = async (row: Awaited<ReturnType<typeof select>>[number]): Promise<StoreSettingsRow> => {
    const rules = await rulesFor(row.deliveryRules);
    const { tenantStatus, ...settings } = row;
    const suspended = tenantStatus === "SUSPENDED";
    return {
    ...settings,
    suspended,
    isOpenOverride: suspended ? false : row.isOpenOverride,
    hasPhysicalAddress: row.hasPhysicalAddress !== false,
    /* O endereço base do frete É o endereço da loja (fonte única); o das regras antigas só vale se não houver outro. */
    deliveryRules: { ...rules, baseAddress: row.address?.trim() || rules.baseAddress },
    botMessages: resolveBotMessages(row.botMessages),
    botKnowledge: resolveKnowledge(row.botKnowledge),
    botPersona: resolvePersona(row.botPersona),
    printSettings: resolvePrintSettings(row.printSettings),
    };
  };

  const [existing] = await select();
  if (existing) return normalize(existing);

  const [tenant] = await db
    .select({ openingHours: tenants.openingHours, isManuallyClosed: tenants.isManuallyClosed })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  if (!tenant) return null;

  await db
    .insert(storeSettings)
    .values({
      tenantId,
      isOpenOverride: tenant.isManuallyClosed ? false : null,
      openingHours: tenant.openingHours,
    })
    .onConflictDoNothing({ target: storeSettings.tenantId });

  const [created] = await select();
  return created ? normalize(created) : null;
}
