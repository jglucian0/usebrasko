import { cache } from "react";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { buildStoreBrand, originFromHost, PLATFORM_BRAND, type StoreBrand } from "@/core/brand/store-brand";
import { resolveStoreTheme, type StoreTheme } from "@/core/brand/store-theme";
import { getTenantRef } from "@/infra/tenant/resolve";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";
import { SITE_URL } from "@/lib/site";

export type RequestBrand = {
  brand: StoreBrand;
  /** Endereço público desta loja (https://loja1.brasko.com.br), para canonical, sitemap e JSON-LD. */
  origin: string;
  logoUrl: string | null;
  /** Logo do painel (menu lateral); o favicon do cardápio usa este, o logo do cardápio segue isolado. */
  panelLogoUrl?: string | null;
  primaryColor: string;
  /** Plano "marca própria": painel, login, erro e apps da equipe com o nome da loja. */
  whiteLabel: boolean;
  /** Tema do site do cliente; nulo = visual padrão (Passaporte e lojas sem tema). */
  theme?: StoreTheme | null;
  /** Página de links crua (use resolveLinksPage). */
  linksPage?: unknown;
  /** Telefone e Instagram para os links automáticos. */
  phoneWhatsapp?: string | null;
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
      instagramHandle: config.tenant.instagramHandle,
      flagship: config.tenant.slug === defaultSlug,
    });
    return {
      brand,
      origin: originFromHost(h.get("x-tenant-host")) ?? SITE_URL,
      logoUrl: config.tenant.logoUrl,
      panelLogoUrl: config.tenant.panelLogoUrl,
      primaryColor: config.tenant.primaryColor,
      whiteLabel: config.tenant.whiteLabel,
      theme: resolveStoreTheme(config.tenant.theme),
      linksPage: config.settings.linksPage,
      phoneWhatsapp: config.tenant.phoneWhatsapp,
    };
  } catch (error) {
    // Sinais internos do Next (rota dinâmica por usar headers(), redirect...) não são falha: seguem adiante.
    unstable_rethrow(error);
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
    whiteLabel: true,
  };
}

/**
 * Marca das telas da EQUIPE (apps do entregador e do garçom, manifestos): a da loja só no plano "marca própria";
 * nas demais é a Brasko. O cardápio nunca passa por aqui: ele é sempre da loja.
 */
export async function getStaffBrand(): Promise<RequestBrand & { platform: boolean }> {
  const found = await getBrandOrDefault();
  if (found.whiteLabel) return { ...found, platform: false };
  return {
    brand: buildStoreBrand({ name: PLATFORM_BRAND.name, slug: "brasko", address: null, flagship: false }),
    origin: found.origin,
    logoUrl: null,
    primaryColor: found.primaryColor,
    whiteLabel: false,
    platform: true,
  };
}
