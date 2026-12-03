/** Dados canônicos do site para SEO (metadata, JSON-LD, sitemap e robots). */
import { PASSPORT_BUSINESS, PASSPORT_OG_IMAGE, PASSPORT_SITE_URL } from "@/core/themes/passport-travel/identity";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || PASSPORT_SITE_URL).replace(/\/+$/, "");

/** Imagem de compartilhamento e endereço estruturado: SÓ da loja de marca própria (as demais usam o próprio cadastro). */
export const OG_IMAGE = PASSPORT_OG_IMAGE;
export const BUSINESS = PASSPORT_BUSINESS;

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
