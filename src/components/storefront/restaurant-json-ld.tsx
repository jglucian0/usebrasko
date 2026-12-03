import type { PublicTenant } from "@/actions/storefront";
import { getProductDisplayPrice } from "@/core/menu/pricing";
import type { CatalogCategory } from "@/core/schemas/product";
import type { OpeningHours } from "@/core/store/opening-hours";
import { cityFromAddress } from "@/core/brand/store-brand";
import { getBrandOrDefault } from "@/infra/brand/get-brand";
import { BUSINESS } from "@/lib/site";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

function openingHoursSpec(hours: OpeningHours) {
  return (Object.keys(hours) as Array<keyof OpeningHours>)
    .filter((key) => hours[key]?.enabled)
    .map((key) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAY_NAMES[Number(key)],
      opens: hours[key].open,
      closes: hours[key].close,
    }));
}

function menuJson(categories: CatalogCategory[], name: string, origin: string, abs: (path: string) => string) {
  const sections = categories
    .map((category) => {
      const items = category.products
        .filter((p) => p.isAvailable)
        .map((p) => ({
          "@type": "MenuItem",
          name: p.name,
          ...(p.description ? { description: p.description } : {}),
          ...(p.imageUrl ? { image: abs(p.imageUrl) } : {}),
          offers: {
            "@type": "Offer",
            price: (getProductDisplayPrice(p).cents / 100).toFixed(2),
            priceCurrency: "BRL",
          },
        }));
      return items.length > 0 ? { "@type": "MenuSection", name: category.name, hasMenuItem: items } : null;
    })
    .filter((s) => s !== null);

  return { "@type": "Menu", name: `Cardápio ${name}`, url: `${origin}/#cardapio`, hasMenuSection: sections };
}

export async function RestaurantJsonLd({
  tenant,
  categories,
}: {
  tenant: PublicTenant;
  categories: CatalogCategory[];
}) {
  const phone = tenant.phoneWhatsapp?.replace(/\D/g, "");
  const { brand, origin, logoUrl } = await getBrandOrDefault();
  const abs = (path: string) => (/^https?:\/\//i.test(path) ? path : `${origin}${path.startsWith("/") ? "" : "/"}${path}`);
  const image = brand.flagship ? abs("/og-image.jpg") : logoUrl ? abs(logoUrl) : null;
  const logo = brand.flagship ? abs("/logo_passaporteburguer.webp") : logoUrl ? abs(logoUrl) : null;
  const city = cityFromAddress(brand.address)?.split(" - ");
  const address = brand.flagship && brand.address
    ? { "@type": "PostalAddress", ...BUSINESS.address }
    : brand.address
      ? { "@type": "PostalAddress", streetAddress: brand.address, addressCountry: "BR", ...(city ? { addressLocality: city[0], addressRegion: city[1] } : {}) }
      : null;

  const data = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    "@id": `${origin}/#restaurant`,
    name: brand.name,
    description: brand.description,
    url: origin,
    ...(image ? { image } : {}),
    ...(logo ? { logo } : {}),
    ...(brand.flagship ? { servesCuisine: "Hamburgueria Artesanal, Smash Burger" } : {}),
    priceRange: "$$",
    ...(phone ? { telephone: `+${phone.startsWith("55") ? phone : `55${phone}`}` } : {}),
    ...(address ? { address } : {}),
    ...(brand.flagship && brand.address ? { geo: { "@type": "GeoCoordinates", ...BUSINESS.geo } } : {}),
    openingHoursSpecification: openingHoursSpec(tenant.openingHours),
    hasMenu: menuJson(categories, brand.name, origin, abs),
    potentialAction: {
      "@type": "OrderAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${origin}/#cardapio`,
        inLanguage: "pt-BR",
        actionPlatform: [
          "http://schema.org/DesktopWebPlatform",
          "http://schema.org/MobileWebPlatform",
        ],
      },
      deliveryMethod: [
        "http://purl.org/goodrelations/v1#DeliveryModeOwnFleet",
        ...(tenant.hasPhysicalAddress === false ? [] : ["http://purl.org/goodrelations/v1#DeliveryModePickUp"]),
      ],
    },
  };

  return (
    <script
      type="application/ld+json"
      // "<" escapado para o conteúdo do cardápio nunca fechar a tag <script>.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\u003c") }}
    />
  );
}
