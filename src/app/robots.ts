import type { MetadataRoute } from "next";

import { robotsDisallow } from "@/core/seo/private-paths";
import { getRequestSite } from "@/infra/seo/request-seo";

/* Muda conforme o endereço: nunca pré-renderizado nem compartilhado entre domínios. */
export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = await getRequestSite();
  /* Painel e endereço sem loja: nada para indexar. */
  if (site.kind === "PRIVATE") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: robotsDisallow() }],
    sitemap: `${site.currentOrigin}/sitemap.xml`,
    host: site.currentOrigin,
  };
}
