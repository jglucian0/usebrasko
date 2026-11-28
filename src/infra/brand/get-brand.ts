import { cache } from "react";
import { headers } from "next/headers";

import { buildStoreBrand, originFromHost, type StoreBrand } from "@/core/brand/store-brand";
import { getTenantRef } from "@/infra/tenant/resolve";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";
import { SITE_URL } from "@/lib/site";

export type RequestBrand = {
  brand: StoreBrand;
  /** Endereço público desta loja (https://loja1.brasko.com.br), para canonical, sitemap e JSON-LD. */
  origin: string;
  logoUrl: string | null;
  primaryColor: string;
};

/**
 * Marca da loja que atende ESTA requisição, a partir do endereço. Lê só do cache (nunca abre o Neon a cada página).
 * Nulo no painel único e em endereço sem loja: quem chama usa a marca da plataforma.
 */
export const getRequestBrand = cache(async (): Promise<RequestBrand | null> => {
  try {
    const ref = await getTenantRef();
    if (!ref) return null;
    const config = await getCachedStoreConfig(ref.id);
    if (!config) return null;
    const h = await headers();
    const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
    const brand = buildStoreBrand({
      name: config.tenant.name,
      slug: config.tenant.slug,
      address: config.settings.address,
      flagship: config.tenant.slug === defaultSlug,
    });
    return {
      brand,
      origin: originFromHost(h.get("x-tenant-host")) ?? SITE_URL,
      logoUrl: config.tenant.logoUrl,
      primaryColor: config.tenant.primaryColor,
    };
  } catch (error) {
    console.warn("[brand] leitura falhou, usando a marca padrão", error);
    return null;
  }
});

/** Marca da loja da requisição ou, sem loja, a marca de marca própria padrão (comportamento de sempre). */
export async function getBrandOrDefault(): Promise<RequestBrand> {
  const found = await getRequestBrand();
  if (found) return found;
  return {
    brand: buildStoreBrand({ name: "Passaporte Burguer", slug: process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer", address: null, flagship: true }),
    origin: SITE_URL,
    logoUrl: null,
    primaryColor: "#f5a623",
  };
}
