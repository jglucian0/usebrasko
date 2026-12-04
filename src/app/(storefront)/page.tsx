import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { getStorefrontData } from "@/actions/storefront";
import { HeroSwitch } from "@/components/storefront/hero-switch";
import { Menu } from "@/components/storefront/menu";
import { RestaurantJsonLd } from "@/components/storefront/restaurant-json-ld";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { resolveHeroTheme } from "@/core/storefront/hero";
import { publicPageViewport, storefrontPageMetadata } from "@/infra/seo/page-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return storefrontPageMetadata("/");
}

export async function generateViewport(): Promise<Viewport> {
  return publicPageViewport();
}

export default async function StorefrontPage() {
  /* A raiz da plataforma nunca chega aqui: o middleware a reescreve para o grupo (marketing). */
  const data = await getStorefrontData();

  /* Endereço sem loja (subdomínio inexistente, domínio não cadastrado): 404 de verdade, resolvido pelo índice em cache. */
  if (!data) notFound();
  /* A vitrine padrão traz a própria topbar (logo, status, conta, sacola): sem o cabeçalho fixo do site acima. */
  const showcase = resolveHeroTheme(data.tenant.heroTheme) === "STANDARD_SHOWCASE";

  return (
    <StorefrontShell tenant={data.tenant} store={data.store} categories={data.categories} hideHeader={showcase}>
      <HeroSwitch tenant={data.tenant} store={data.store} zones={data.zones} categories={data.categories} />
      <RestaurantJsonLd tenant={data.tenant} categories={data.categories} />
      <Menu categories={data.categories} storeOpen={data.store.isOpen} belowFold compactHero={showcase} />
    </StorefrontShell>
  );
}
