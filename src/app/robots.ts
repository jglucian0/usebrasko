import type { MetadataRoute } from "next";

import { getHostTarget } from "@/infra/tenant/resolve";
import { getBrandOrDefault, getRequestBrand } from "@/infra/brand/get-brand";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const target = await getHostTarget().catch(() => null);
  /* Painel único e endereço sem loja: nada para indexar. */
  if (target?.kind === "PANEL" || !(await getRequestBrand())) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  const { origin } = await getBrandOrDefault();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin/", "/checkout/", "/carrinho/", "/entregador/", "/garcom/", "/mesa/", "/milhas/", "/pedidos/", "/meus-pedidos/", "/meu-passaporte/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
