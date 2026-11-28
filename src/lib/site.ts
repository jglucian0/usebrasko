/** Dados canônicos do site para SEO (metadata, JSON-LD, sitemap e robots). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://passaporteburguer.com.br").replace(/\/+$/, "");

export const OG_IMAGE = { url: "/og-image.jpg", width: 1200, height: 630, alt: "Passaporte Burguer — hamburgueria artesanal e smash delivery em Maringá-PR" };

/** Endereço estruturado da loja de marca própria (JSON-LD); as demais lojas usam o endereço cadastrado. */
export const BUSINESS = {
  address: {
    streetAddress: "Av. São Paulo, 123",
    addressLocality: "Maringá",
    addressRegion: "PR",
    postalCode: "87030-010",
    addressCountry: "BR",
  },
  geo: { latitude: -23.4139, longitude: -51.9378 },
} as const;

/** Torna absoluta uma URL de imagem relativa (ex.: "/lanches/x.webp"). */
export function absoluteUrl(path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Alt descritivo para fotos de produtos (sem citar loja: o mesmo componente serve a todas). */
export function productImageAlt(name: string, description: string | null | undefined, isBurger: boolean): string {
  const base = isBurger ? `Hambúrguer artesanal ${name}` : `${name} do cardápio`;
  const detail = description?.replace(/\s+/g, " ").trim();
  if (!detail) return base;
  const short = detail.length > 110 ? `${detail.slice(0, 107).trimEnd()}...` : detail;
  return `${base}: ${short}`;
}
