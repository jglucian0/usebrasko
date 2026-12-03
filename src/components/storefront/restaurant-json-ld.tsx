import type { PublicTenant } from "@/actions/storefront";
import { JsonLd } from "@/components/seo/json-ld";
import { cityFromAddress } from "@/core/brand/store-brand";
import type { CatalogCategory } from "@/core/schemas/product";
import { buildRestaurantJsonLd } from "@/core/seo/restaurant-jsonld";
import { PASSPORT_TEXT } from "@/core/themes/passport-travel/identity";
import { getRequestSite } from "@/infra/seo/request-seo";
import { BUSINESS } from "@/lib/site";

export async function RestaurantJsonLd({ tenant, categories }: { tenant: PublicTenant; categories: CatalogCategory[] }) {
  const site = await getRequestSite();
  if (site.kind !== "STORE") return null;
  const { found, config, seo, canonical } = site.store;
  const { brand, logoUrl } = found;

  /* Endereço detalhado e ponto do tema só valem enquanto o cadastro ainda é o endereço histórico da marca própria. */
  const preset = brand.flagship && brand.address === PASSPORT_TEXT.address;
  const city = cityFromAddress(brand.address)?.split(" - ");
  const address: Record<string, string> | null = preset
    ? { ...BUSINESS.address }
    : brand.address
      ? { streetAddress: brand.address, addressCountry: "BR", ...(city ? { addressLocality: city[0], addressRegion: city[1] } : {}) }
      : null;
  const rules = config.settings.deliveryRules;
  const geo =
    typeof rules?.baseLatitude === "number" && typeof rules.baseLongitude === "number"
      ? { latitude: rules.baseLatitude, longitude: rules.baseLongitude }
      : preset
        ? { ...BUSINESS.geo }
        : null;

  return (
    <JsonLd
      data={buildRestaurantJsonLd({
        name: brand.name,
        description: seo.description,
        niche: tenant.niche,
        origin: canonical,
        image: seo.image?.url ?? null,
        logo: brand.flagship ? "/logo_passaporteburguer.webp" : logoUrl,
        publicPhone: tenant.phoneWhatsapp,
        hasPhysicalAddress: tenant.hasPhysicalAddress !== false,
        address,
        geo,
        ...(brand.flagship ? { cuisine: "Hamburgueria Artesanal, Smash Burger", priceRange: "$$" } : {}),
        openingHours: tenant.openingHours,
        categories,
      })}
    />
  );
}
