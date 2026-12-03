import type { MetadataRoute } from "next";

import { PLATFORM_PUBLIC_PATHS } from "@/core/seo/platform";
import { buildStoreSitemap, isCanonicalHost } from "@/core/seo/tenant-seo";
import { getContentUpdatedAt } from "@/infra/seo/content-updated-at";
import { getRequestSite } from "@/infra/seo/request-seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await getRequestSite();
  if (site.kind === "PRIVATE") return [];
  /* Raiz da plataforma: só páginas institucionais, nunca lojas. */
  if (site.kind === "PLATFORM") {
    return PLATFORM_PUBLIC_PATHS.map((path) => ({ url: `${site.origin}${path}`, changeFrequency: "weekly" as const, priority: path === "/" ? 1 : 0.3 }));
  }
  const { seo, canonical, tenantId } = site.store;
  /* Loja em rascunho, ou endereço alternativo (a loja tem domínio próprio): nada a oferecer ao buscador por aqui. */
  if (!seo.indexable || !isCanonicalHost(site.currentOrigin, canonical)) return [];
  return buildStoreSitemap(canonical, await getContentUpdatedAt(tenantId));
}
