/**
 * Schema.org da vitrine de uma loja (Restaurant ou CafeOrCoffeeShop). Recebe só o telefone PÚBLICO; endereço, mapa e
 * retirada somem quando a loja não atende em endereço físico. Regra pura.
 */
import { getProductDisplayPrice } from "../menu/pricing";
import type { CatalogCategory } from "../schemas/product";
import { resolveNiche, type Niche } from "../store/niche";
import type { OpeningHours } from "../store/opening-hours";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MAX_ITEMS_PER_SECTION = 30;
const CUISINE: Partial<Record<Niche, string>> = { HAMBURGUERIA: "Hambúrguer", PIZZARIA: "Pizza", CAFETERIA: "Café" };

export type RestaurantJsonLdInput = {
  name: string;
  description: string;
  niche: string | null | undefined;
  /** Endereço canônico, sem barra final. */
  origin: string;
  image: string | null;
  logo: string | null;
  /** WhatsApp público da loja (`tenants.phone_whatsapp`). Nunca o telefone do proprietário. */
  publicPhone: string | null | undefined;
  hasPhysicalAddress: boolean;
  /** Campos do PostalAddress; ignorados quando a loja não tem endereço físico. */
  address: Record<string, string> | null;
  geo: { latitude: number; longitude: number } | null;
  cuisine?: string;
  priceRange?: string;
  openingHours: OpeningHours;
  categories: CatalogCategory[];
};

export function buildRestaurantJsonLd(input: RestaurantJsonLdInput) {
  const { origin } = input;
  const niche = resolveNiche(input.niche);
  const abs = (path: string) => (/^https?:\/\//i.test(path) ? path : `${origin}${path.startsWith("/") ? "" : "/"}${path}`);
  const digits = (input.publicPhone ?? "").replace(/\D/g, "");
  const physical = input.hasPhysicalAddress;

  const sections = input.categories.flatMap((category) => {
    const items = category.products
      .filter((p) => p.isAvailable)
      .slice(0, MAX_ITEMS_PER_SECTION)
      .map((p) => ({
        "@type": "MenuItem",
        name: p.name,
        ...(p.description ? { description: p.description } : {}),
        ...(p.imageUrl ? { image: abs(p.imageUrl) } : {}),
        offers: { "@type": "Offer", price: (getProductDisplayPrice(p).cents / 100).toFixed(2), priceCurrency: "BRL" },
      }));
    return items.length > 0 ? [{ "@type": "MenuSection", name: category.name, hasMenuItem: items }] : [];
  });

  const cuisine = input.cuisine ?? CUISINE[niche];
  return {
    "@context": "https://schema.org",
    "@type": niche === "CAFETERIA" ? "CafeOrCoffeeShop" : "Restaurant",
    "@id": `${origin}/#restaurant`,
    name: input.name,
    description: input.description,
    url: `${origin}/`,
    ...(input.image ? { image: abs(input.image) } : {}),
    ...(input.logo ? { logo: abs(input.logo) } : {}),
    ...(cuisine ? { servesCuisine: cuisine } : {}),
    ...(input.priceRange ? { priceRange: input.priceRange } : {}),
    ...(digits ? { telephone: `+${digits.startsWith("55") && digits.length > 11 ? digits : `55${digits}`}` } : {}),
    ...(physical && input.address ? { address: { "@type": "PostalAddress", ...input.address } } : {}),
    ...(physical && input.geo ? { geo: { "@type": "GeoCoordinates", ...input.geo } } : {}),
    openingHoursSpecification: (Object.keys(input.openingHours) as Array<keyof OpeningHours>)
      .filter((key) => input.openingHours[key]?.enabled)
      .map((key) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: DAY_NAMES[Number(key)],
        opens: input.openingHours[key].open,
        closes: input.openingHours[key].close,
      })),
    ...(sections.length ? { hasMenu: { "@type": "Menu", name: `Cardápio ${input.name}`, url: `${origin}/#cardapio`, hasMenuSection: sections } } : {}),
    potentialAction: {
      "@type": "OrderAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${origin}/#cardapio`,
        inLanguage: "pt-BR",
        actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"],
      },
      deliveryMethod: [
        "http://purl.org/goodrelations/v1#DeliveryModeOwnFleet",
        ...(physical ? ["http://purl.org/goodrelations/v1#DeliveryModePickUp"] : []),
      ],
    },
  };
}
