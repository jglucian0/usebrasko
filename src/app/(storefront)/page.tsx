import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getStorefrontData } from "@/actions/storefront";
import { Hero } from "@/components/storefront/hero";
import { Menu } from "@/components/storefront/menu";
import { RestaurantJsonLd } from "@/components/storefront/restaurant-json-ld";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

export default async function StorefrontPage() {
  const data = await getStorefrontData();

  /* Endereço sem loja (subdomínio inexistente, domínio não cadastrado): 404 de verdade, resolvido pelo índice em cache. */
  if (!data) notFound();

  return (
    <StorefrontShell tenant={data.tenant} store={data.store} categories={data.categories}>
      <Hero
        tenant={data.tenant}
        store={data.store}
        zones={data.zones}
        categories={data.categories}
      />
      <RestaurantJsonLd tenant={data.tenant} categories={data.categories} />
      <Menu categories={data.categories} storeOpen={data.store.isOpen} belowFold />
    </StorefrontShell>
  );
}
