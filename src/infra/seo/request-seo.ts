import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";

import { cityFromAddress, originFromHost } from "@/core/brand/store-brand";
import { platformOrigin } from "@/core/seo/platform";
import { buildStoreSeo, canonicalOrigin, resolveTenantSeo, type StoreSeo } from "@/core/seo/tenant-seo";
import { getRequestBrand, type RequestBrand } from "@/infra/brand/get-brand";
import { getHostTarget, getTenantRef } from "@/infra/tenant/resolve";
import { getCachedPrimaryHost } from "@/infra/tenant/storefront-origin";
import { getCachedMenu, getCachedStoreConfig, type CachedStoreConfig } from "@/lib/cache/store-cache";
import { OG_IMAGE, SITE_URL } from "@/lib/site";

export type RequestStore = {
  found: RequestBrand;
  config: CachedStoreConfig;
  tenantId: string;
  seo: StoreSeo;
  /** Endereço canônico da loja (sem barra final). */
  canonical: string;
};

/**
 * O que o endereço desta requisição é, para fins de SEO:
 *  PLATFORM = site institucional da Brasko; STORE = cardápio de uma loja; PRIVATE = painel ou endereço sem loja.
 */
export type RequestSite =
  | { kind: "PLATFORM"; origin: string; currentOrigin: string }
  | { kind: "STORE"; currentOrigin: string; store: RequestStore }
  | { kind: "PRIVATE"; origin: string; currentOrigin: string };

/** Tudo vem do cache (índice de endereços, configuração e cardápio): rastreador não acorda o Neon a cada página. */
export const getRequestSite = cache(async (): Promise<RequestSite> => {
  const platform = platformOrigin(process.env.PLATFORM_BASE_DOMAIN);
  try {
    const h = await headers();
    const currentOrigin = originFromHost(h.get("x-tenant-host")) ?? platform;
    const target = await getHostTarget();
    if (target.kind === "PLATFORM_ROOT") return { kind: "PLATFORM", origin: platform, currentOrigin };

    const closed: RequestSite = { kind: "PRIVATE", origin: platform, currentOrigin };
    if (target.kind === "PANEL" || target.kind === "PANEL_OF_DOMAIN" || target.kind === "UNKNOWN") return closed;

    const [ref, found] = await Promise.all([getTenantRef(), getRequestBrand()]);
    if (!ref || !found) return closed;
    const config = await getCachedStoreConfig(ref.id);
    if (!config) return closed;

    const [menu, primaryHost] = await Promise.all([
      getCachedMenu(ref.id).catch(() => []),
      getCachedPrimaryHost(ref.id).catch(() => null),
    ]);
    const seo = buildStoreSeo({
      brand: found.brand,
      niche: config.tenant.niche,
      /* Sem endereço público, a cidade de atendimento das regras de entrega ainda pode ser citada. */
      city: cityFromAddress(found.brand.address) ?? (config.settings.deliveryRules?.city?.trim() || null),
      categories: menu.filter((c) => c.products.some((p) => p.isAvailable)).map((c) => c.name),
      hasPhysicalAddress: config.settings.hasPhysicalAddress !== false,
      logoUrl: found.logoUrl,
      primaryColor: found.primaryColor,
      seo: resolveTenantSeo(config.tenant.seo),
      flagshipImage: OG_IMAGE,
    });
    const canonical = canonicalOrigin({
      currentOrigin,
      target: target.kind,
      primaryHost,
      flagship: found.brand.flagship,
      flagshipUrl: SITE_URL,
    });
    return { kind: "STORE", currentOrigin, store: { found, config, tenantId: ref.id, seo, canonical } };
  } catch (error) {
    /* Sinais internos do Next (rota dinâmica por usar headers()) seguem adiante. */
    unstable_rethrow(error);
    console.warn("[seo] leitura falhou, endereço tratado como não indexável", error);
    return { kind: "PRIVATE", origin: platform, currentOrigin: platform };
  }
});
