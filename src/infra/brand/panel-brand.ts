import { panelUsesOwnBrand } from "@/core/brand/store-brand";
import type { PanelBrand } from "@/components/admin/panel-brand-context";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

/** Marca do painel de uma loja (do cache; nunca abre o Neon a cada página). Falha ou loja sem cache = marca da plataforma. */
export async function getPanelBrand(tenantId: string): Promise<PanelBrand> {
  try {
    const config = await getCachedStoreConfig(tenantId);
    if (!config) return { own: false, storeName: "" };
    const flagship = config.tenant.slug === (process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer");
    return { own: panelUsesOwnBrand(flagship), storeName: config.tenant.name };
  } catch (error) {
    console.warn("[panel-brand] leitura falhou, usando a marca da plataforma", error);
    return { own: false, storeName: "" };
  }
}
