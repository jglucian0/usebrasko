import type { Metadata } from "next";

import { panelLogoFor } from "@/core/brand/panel-logo";

import { getRequestBrand } from "./get-brand";

export { PLATFORM_SITE_ICONS };

type Icons = NonNullable<Metadata["icons"]>;

/** Ícones da plataforma (Brasko): painel único e loja sem logo cadastrada. */
const PLATFORM_SITE_ICONS: Icons = {
  icon: [
    { url: "/brasko/favicon.ico", sizes: "any" },
    { url: "/brasko/favicon-32.png", sizes: "32x32", type: "image/png" },
    { url: "/brasko/icon-512.png", sizes: "512x512", type: "image/png" },
  ],
  apple: [{ url: "/brasko/apple-icon-180.png", sizes: "180x180", type: "image/png" }],
};

const FLAGSHIP_SITE_ICONS: Icons = {
  icon: [
    { url: "/brand/passaporte-favicon.ico", sizes: "any" },
    { url: "/brand/passaporte-icon.png", sizes: "512x512", type: "image/png" },
  ],
  apple: [{ url: "/brand/passaporte-apple-icon.png", sizes: "180x180", type: "image/png" }],
};

/**
 * Favicon do endereço: a loja de marca própria usa o dela, a que tem logo cadastrada usa a logo e o painel
 * único (ou loja sem logo) usa a Brasko. Cliente com marca própria nunca mostra a Brasko.
 */
export async function getSiteIcons(isPanel: boolean): Promise<Icons> {
  if (isPanel) return PLATFORM_SITE_ICONS;
  const found = await getRequestBrand().catch(() => null);
  if (!found) return PLATFORM_SITE_ICONS;
  if (found.brand.flagship) return FLAGSHIP_SITE_ICONS;
  // Favicon = logo do menu lateral do painel (com o do cardápio como reserva); o logo do cardápio em si não muda.
  const icon = panelLogoFor(found.panelLogoUrl, found.logoUrl);
  if (icon) return { icon: [{ url: icon }], apple: [{ url: icon }] };
  return PLATFORM_SITE_ICONS;
}

/** Ícones dos apps instalados (entregador/garçom): da loja só no plano "marca própria"; nos demais, a Brasko. */
export async function getAppIcons(kind: "entregador" | "garcom"): Promise<Icons> {
  const found = await getRequestBrand().catch(() => null);
  if (found?.whiteLabel && found.brand.flagship) {
    return {
      icon: [{ url: `/${kind}/icon-192.webp`, sizes: "192x192", type: "image/webp" }],
      apple: [{ url: `/${kind}/icon-180.webp`, sizes: "180x180", type: "image/webp" }],
    };
  }
  if (found?.whiteLabel && found.logoUrl) return { icon: [{ url: found.logoUrl }], apple: [{ url: found.logoUrl }] };
  return {
    icon: [{ url: "/brasko/app-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/brasko/app-180.png", sizes: "180x180", type: "image/png" }],
  };
}
