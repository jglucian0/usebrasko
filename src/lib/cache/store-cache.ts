import { eq, ne } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import type { CatalogDeliveryZone } from "@/core/schemas/product";
import { resolveDineInSettings } from "@/core/store/dine-in-settings";
import { ALL_MODULES, resolveModules, type StoreModules } from "@/core/store/modules";
import type { OpeningHours } from "@/core/store/opening-hours";
import { db } from "@/infra/db";
import { loadCatalog, loadDeliveryZones, type CatalogCategoryWithStatus } from "@/infra/db/queries";
import { storeSettings, tenants, type DeliveryRules } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";

import type { OperatingSchedule } from "@/lib/cron/operating-window";

import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
import { loadIntegrations } from "@/infra/integrations/store";

/**
 * Leituras públicas de alta leitura e baixa escrita. Cada uma tem sua tag: o painel admin chama
 * `revalidateStoreCache(...)` ao alterar o dado, e o TTL é só a rede de segurança.
 * Pedidos (checkout) NÃO usam estas leituras: validam horário, preço e frete direto no banco.
 */

export type CachedTenant = {
  id: string;
  name: string;
  slug: string;
  phoneWhatsapp: string | null;
  logoUrl: string | null;
  panelLogoUrl: string | null;
  instagramHandle: string | null;
  heroTheme: string | null;
  heroBadgeText: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  primaryColor: string;
  whiteLabel: boolean;
  loyaltyProgramName: string;
  loyaltyUnitLabel: string;
  loyaltyMode: string;
  loyaltyIcon: string;
  niche: string;
  customerPortalTheme: string;
  enableStampsCollection: boolean;
  /** Tema do site do cliente (cru do banco; use resolveStoreTheme). */
  theme: unknown;
  /** SEO opcional do operador (cru do banco; use resolveTenantSeo). */
  seo?: unknown;
  minOrderCents: number;
};

export type CachedStoreConfig = {
  tenant: CachedTenant;
  settings: {
    openingHours: OpeningHours;
    isOpenOverride: boolean | null;
    /** Loja suspensa pelo operador (aparece fechada). */
    suspended: boolean;
    estimatedDeliveryMinutes: number;
    address: string | null;
    /** Página de links crua (use resolveLinksPage). */
    linksPage: unknown;
    hasPhysicalAddress: boolean;
    /** Regras de entrega da loja (cidade, ponto, raio e faixas). */
    deliveryRules: DeliveryRules;
  };
};

/** Categorias, produtos, preços, disponibilidade e grupos de adicionais. */
export function getCachedMenu(tenantId: string): Promise<CatalogCategoryWithStatus[]> {
  return unstable_cache(() => loadCatalog(tenantId), ["store-menu", tenantId], {
    tags: [CACHE_TAGS.menu],
    revalidate: CACHE_TTL_SECONDS.menu,
  })();
}

/** Dados da loja + horários, override aberto/fechado e tempo médio (o status é calculado a cada visita). */
export function getCachedStoreConfig(tenantId: string): Promise<CachedStoreConfig | null> {
  return unstable_cache(
    async (): Promise<CachedStoreConfig | null> => {
      const [tenant] = await db
        .select({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          phoneWhatsapp: tenants.phoneWhatsapp,
          logoUrl: tenants.logoUrl,
          panelLogoUrl: tenants.panelLogoUrl,
          instagramHandle: tenants.instagramHandle,
          heroTheme: tenants.heroTheme,
          heroBadgeText: tenants.heroBadgeText,
          heroTitle: tenants.heroTitle,
          heroSubtitle: tenants.heroSubtitle,
          primaryColor: tenants.primaryColor,
          whiteLabel: tenants.whiteLabel,
          loyaltyProgramName: tenants.loyaltyProgramName,
          loyaltyUnitLabel: tenants.loyaltyUnitLabel,
          loyaltyMode: tenants.loyaltyMode,
          loyaltyIcon: tenants.loyaltyIcon,
          niche: tenants.niche,
          customerPortalTheme: tenants.customerPortalTheme,
          enableStampsCollection: tenants.enableStampsCollection,
          theme: tenants.theme,
          seo: tenants.seo,
          minOrderCents: tenants.minOrderCents,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!tenant) return null;

      const settings = await loadStoreSettings(tenantId);
      if (!settings) return null;

      return {
        tenant,
        settings: {
          openingHours: settings.openingHours,
          isOpenOverride: settings.isOpenOverride,
          suspended: settings.suspended,
          estimatedDeliveryMinutes: settings.estimatedDeliveryMinutes,
          address: settings.address,
          hasPhysicalAddress: settings.hasPhysicalAddress,
          linksPage: settings.linksPage,
          deliveryRules: settings.deliveryRules,
        },
      };
    },
    ["store-config", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.storeConfig },
  )();
}

/** Horário de funcionamento + override, para os crons/health decidirem se o Neon precisa ficar acordado. */
export function getCachedOperatingSchedule(tenantId: string): Promise<OperatingSchedule | null> {
  return unstable_cache(
    async (): Promise<OperatingSchedule | null> => {
      const settings = await loadStoreSettings(tenantId);
      return settings ? { openingHours: settings.openingHours, isOpenOverride: settings.isOpenOverride } : null;
    },
    ["operating-schedule", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.operatingSchedule },
  )();
}

/** Ids PÚBLICOS de anúncio/analytics da loja (nunca os segredos), em cache: o layout os lê em toda página. */
export function getCachedTrackingIds(tenantId: string): Promise<{ pixelId: string | null; gaId: string | null }> {
  return unstable_cache(
    async () => {
      const found = await loadIntegrations(tenantId);
      return { pixelId: found.metaPixelId, gaId: found.gaMeasurementId };
    },
    ["tracking-ids", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.operatingSchedule },
  )();
}

/**
 * Horário de funcionamento de TODAS as lojas (só horário + override, sem dados de negócio), em cache. É o que o keep-alive
 * do Neon usa para ficar acordado enquanto QUALQUER loja funciona e dormir quando nenhuma funciona (uma consulta por dia;
 * criar ou editar loja invalida a tag `store-config`).
 */
export function getCachedAllOperatingSchedules(): Promise<OperatingSchedule[]> {
  return unstable_cache(
    async (): Promise<OperatingSchedule[]> => {
      const rows = await db
        .select({
          tenantHours: tenants.openingHours,
          hours: storeSettings.openingHours,
          isOpenOverride: storeSettings.isOpenOverride,
        })
        .from(tenants)
        .leftJoin(storeSettings, eq(storeSettings.tenantId, tenants.id))
        /* Loja suspensa não mantém o banco acordado. */
        .where(ne(tenants.status, "SUSPENDED"));
      return rows.map((r) => ({ openingHours: r.hours ?? r.tenantHours, isOpenOverride: r.isOpenOverride ?? null }));
    },
    ["all-operating-schedules"],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.operatingSchedule },
  )();
}

/**
 * O salão está ligado? (`dine_in_settings.enabled`). Lido do cache (R2 via OpenNext): o polling do app do garçom
 * consulta isto ANTES de qualquer leitura do Neon, então loja sem salão nunca acorda o banco por causa dele.
 * Mudou em Config → Salão & Mesas? A ação invalida a tag `store-config`.
 */
export function getCachedDineInEnabled(tenantId: string): Promise<boolean> {
  return unstable_cache(
    async (): Promise<boolean> => {
      const [row] = await db.select({ raw: storeSettings.dineInSettings }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
      return resolveDineInSettings(row?.raw).enabled;
    },
    ["dine-in-enabled", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.storeConfig },
  )();
}

/**
 * Módulos ligados (menu lateral e abas do financeiro). Cache na tag `store-config`: o menu não abre o Neon a cada
 * página. Falha de leitura é tratada por quem chama (cai em "tudo ligado" para não esconder funções por erro).
 */
export function getCachedModules(tenantId: string): Promise<StoreModules> {
  return unstable_cache(
    async (): Promise<StoreModules> => {
      const [row] = await db
        .select({ modules: storeSettings.modules, dineIn: storeSettings.dineInSettings })
        .from(storeSettings)
        .where(eq(storeSettings.tenantId, tenantId))
        .limit(1);
      return resolveModules(row?.modules, resolveDineInSettings(row?.dineIn).enabled);
    },
    ["store-modules", tenantId],
    { tags: [CACHE_TAGS.storeConfig], revalidate: CACHE_TTL_SECONDS.storeConfig },
  )();
}

/** Como `getCachedModules`, mas uma falha de leitura mostra tudo (nunca esconde função por causa de erro). */
export async function getModulesOrAll(tenantId: string): Promise<StoreModules> {
  try {
    return await getCachedModules(tenantId);
  } catch (error) {
    console.warn("[modules] leitura falhou, mostrando todos", error);
    return ALL_MODULES;
  }
}

/** Zonas de entrega (área de cobertura). */
export function getCachedDeliveryZones(tenantId: string): Promise<CatalogDeliveryZone[]> {
  return unstable_cache(() => loadDeliveryZones(tenantId), ["delivery-zones", tenantId], {
    tags: [CACHE_TAGS.deliveryRules],
    revalidate: CACHE_TTL_SECONDS.deliveryRules,
  })();
}

/** Ponto exato da loja (Config → Entregas); null = ainda não marcado (quem chama usa o ponto padrão). */
export function getCachedStoreOrigin(tenantId: string): Promise<{ lat: number; lon: number } | null> {
  return unstable_cache(
    async () => {
      const rules = (await loadStoreSettings(tenantId))?.deliveryRules;
      return typeof rules?.baseLatitude === "number" && typeof rules.baseLongitude === "number" ? { lat: rules.baseLatitude, lon: rules.baseLongitude } : null;
    },
    ["store-origin", tenantId],
    { tags: [CACHE_TAGS.deliveryRules], revalidate: CACHE_TTL_SECONDS.deliveryRules },
  )();
}
