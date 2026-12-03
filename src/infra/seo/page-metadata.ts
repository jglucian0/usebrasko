import type { Metadata, Viewport } from "next";

import { buildPlatformHomeMetadata, PLATFORM_SEO_CONFIG } from "@/core/seo/platform";
import { buildStorePageMetadata } from "@/core/seo/tenant-seo";

import { getRequestSite } from "./request-seo";

/** Metadados de "/" e "/cardapio" conforme o endereço. Endereço sem loja herda a base (a página responde 404). */
export async function storefrontPageMetadata(path: "/" | "/cardapio"): Promise<Metadata> {
  const site = await getRequestSite();
  if (site.kind === "PLATFORM") return path === "/" ? buildPlatformHomeMetadata(site.origin) : {};
  if (site.kind !== "STORE") return {};
  const { seo, canonical } = site.store;
  return buildStorePageMetadata(seo, canonical, path === "/" ? { path } : { path, title: "Cardápio", shareTitle: `Cardápio | ${seo.siteName}` });
}

/** Barra do navegador na cor da loja (a de marca própria mantém a cor do tema dela, definida no layout). */
export async function publicPageViewport(): Promise<Viewport> {
  const site = await getRequestSite();
  if (site.kind === "PLATFORM") return { themeColor: PLATFORM_SEO_CONFIG.themeColor };
  if (site.kind !== "STORE" || site.store.found.brand.flagship) return {};
  return { themeColor: site.store.seo.themeColor };
}
