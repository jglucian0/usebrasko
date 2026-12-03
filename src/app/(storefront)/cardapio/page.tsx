import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { getStorefrontData } from "@/actions/storefront";
import { Menu } from "@/components/storefront/menu";
import { RestaurantJsonLd } from "@/components/storefront/restaurant-json-ld";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { publicPageViewport, storefrontPageMetadata } from "@/infra/seo/page-metadata";

/* Atalho para quem já vem decidido (ex.: link do Instagram): só o cardápio, sem o hero.
   A página inicial continua sendo a canônica para buscadores. */
export async function generateMetadata(): Promise<Metadata> {
  return storefrontPageMetadata("/cardapio");
}

export async function generateViewport(): Promise<Viewport> {
  return publicPageViewport();
}

export default async function MenuOnlyPage() {
  const data = await getStorefrontData();

  /* Endereço sem loja (subdomínio inexistente, domínio não cadastrado): 404 de verdade, resolvido pelo índice em cache. */
  if (!data) notFound();

  return (
    <StorefrontShell tenant={data.tenant} store={data.store} categories={data.categories}>
      <RestaurantJsonLd tenant={data.tenant} categories={data.categories} />
      <Menu categories={data.categories} storeOpen={data.store.isOpen} showFeatured />
    </StorefrontShell>
  );
}
