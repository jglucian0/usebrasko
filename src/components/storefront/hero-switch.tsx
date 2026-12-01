import type { PublicTenant } from "@/actions/storefront";
import type { CatalogCategory, CatalogDeliveryZone } from "@/core/schemas/product";
import type { StoreStatus } from "@/core/store/opening-hours";
import { resolveHeroTheme } from "@/core/storefront/hero";

import { Hero as PassportTravelHero } from "./hero";
import { SignatureShowcaseHero } from "./signature-showcase-hero";

/**
 * Escolhe o hero da vitrine pelo tema da loja. `PASSPORT_TRAVEL` é o hero de viagem da Passaporte (não muda);
 * `STANDARD_SHOWCASE` é a vitrine padrão das demais lojas.
 */
export function HeroSwitch({
  tenant,
  store,
  zones,
  categories,
}: {
  tenant: PublicTenant;
  store: StoreStatus;
  zones: CatalogDeliveryZone[];
  categories: CatalogCategory[];
}) {
  const theme = resolveHeroTheme(tenant.heroTheme);
  if (theme === "PASSPORT_TRAVEL") {
    return <PassportTravelHero tenant={tenant} store={store} zones={zones} categories={categories} />;
  }
  return <SignatureShowcaseHero tenant={tenant} store={store} categories={categories} />;
}
