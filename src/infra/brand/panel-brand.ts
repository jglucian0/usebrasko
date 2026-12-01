import { resolveLoyalty } from "@/core/loyalty/program";
import { panelLogoFor } from "@/core/brand/panel-logo";
import { panelUsesOwnBrand } from "@/core/brand/store-brand";
import type { PanelBrand } from "@/components/admin/panel-brand-context";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

/** Marca do painel de uma loja (do cache; nunca abre o Neon a cada página). Falha ou loja sem cache = marca da plataforma. */
export async function getPanelBrand(tenantId: string): Promise<PanelBrand> {
  try {
    const config = await getCachedStoreConfig(tenantId);
    if (!config) return { own: false, storeName: "" };
    return { own: panelUsesOwnBrand(config.tenant.whiteLabel), storeName: config.tenant.name, primaryColor: config.tenant.primaryColor,
      /* Logo do painel (menu lateral): o próprio, ou o do cardápio enquanto não houver um. */
      logoUrl: panelLogoFor(config.tenant.panelLogoUrl, config.tenant.logoUrl),
      loyalty: resolveLoyalty({
        name: config.tenant.loyaltyProgramName,
        unitLabel: config.tenant.loyaltyUnitLabel,
        mode: config.tenant.loyaltyMode,
        icon: config.tenant.loyaltyIcon,
      }),
    };
  } catch (error) {
    console.warn("[panel-brand] leitura falhou, usando a marca da plataforma", error);
    return { own: false, storeName: "" };
  }
}
