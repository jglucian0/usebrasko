/**
 * SEO do site institucional da plataforma (usebrasko.com.br e www.): a Brasko como software B2B. Nada aqui vem de uma
 * loja, e nenhuma loja usa isto. O site de vendas (grupo (marketing)) usa esta configuração. Regra pura.
 */
import type { Metadata } from "next";

import { PLATFORM_SITE_PATHS } from "../platform-site/routes";
import { DEFAULT_PLATFORM_BASE_DOMAIN } from "../super-admin/urls";
import { normalizeHost } from "../tenant/host";

export const PLATFORM_SEO_CONFIG = {
  name: "Brasko",
  title: "Brasko — Sistema de Delivery, Cardápio Digital, PDV e Pedidos no WhatsApp",
  description:
    "Sistema para restaurantes, hamburguerias e cafeterias: cardápio digital sem taxa por pedido, PDV integrado e atendimento com pedidos automáticos no WhatsApp.",
  keywords: [
    "sistema de delivery",
    "cardápio digital",
    "cardápio digital sem taxa por pedido",
    "PDV para restaurante",
    "pedidos no WhatsApp",
    "sistema para hamburgueria",
    "sistema para cafeteria",
    "Brasko",
  ],
  themeColor: "#121417",
  ogImage: { url: "/brasko/og-image.png", width: 1200, height: 630, alt: "Brasko — do pedido ao lucro" },
  logoPath: "/brasko/icon-512.png",
} as const;

/** Páginas institucionais públicas (sitemap da raiz). Rota nova entra em core/platform-site/routes.ts. */
export const PLATFORM_PUBLIC_PATHS = PLATFORM_SITE_PATHS;

/** Endereço canônico da plataforma: sempre o domínio raiz, sem "www.". */
export function platformOrigin(baseDomain: string | null | undefined): string {
  const base = normalizeHost(baseDomain);
  return `https://${base && base !== "localhost" ? base : DEFAULT_PLATFORM_BASE_DOMAIN}`;
}

/** Metadados comuns às páginas da raiz (sem canonical: cada página declara a sua). */
export function buildPlatformMetadata(origin: string, icons: Metadata["icons"]): Metadata {
  const { name, title, description, keywords, ogImage } = PLATFORM_SEO_CONFIG;
  return {
    metadataBase: new URL(origin),
    title: { default: title, template: `%s | ${name}` },
    description,
    keywords: [...keywords],
    applicationName: name,
    icons,
    robots: { index: true, follow: true },
    openGraph: { type: "website", locale: "pt_BR", siteName: name, title, description, images: [{ ...ogImage }] },
    twitter: { card: "summary_large_image", title, description, images: [ogImage.url] },
  };
}

/** Metadados das demais páginas institucionais (o título recebe " | Brasko" pelo modelo do layout). */
export function buildPlatformPageMetadata(origin: string, page: { path: string; title: string; description: string }): Metadata {
  const { name, ogImage } = PLATFORM_SEO_CONFIG;
  const url = `${origin}${page.path}`;
  const shareTitle = `${page.title} | ${name}`;
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { type: "website", locale: "pt_BR", url, siteName: name, title: shareTitle, description: page.description, images: [{ ...ogImage }] },
    twitter: { card: "summary_large_image", title: shareTitle, description: page.description, images: [ogImage.url] },
  };
}

/** Metadados da página inicial institucional. */
export function buildPlatformHomeMetadata(origin: string): Metadata {
  const { name, title, description, ogImage } = PLATFORM_SEO_CONFIG;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `${origin}/` },
    robots: { index: true, follow: true },
    openGraph: { type: "website", locale: "pt_BR", url: `${origin}/`, siteName: name, title, description, images: [{ ...ogImage }] },
  };
}

export function buildPlatformJsonLd(origin: string) {
  const { name, description, logoPath, ogImage } = PLATFORM_SEO_CONFIG;
  const organizationId = `${origin}/#organization`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": organizationId, name, url: `${origin}/`, logo: `${origin}${logoPath}` },
      {
        "@type": "SoftwareApplication",
        "@id": `${origin}/#software`,
        name,
        description,
        url: `${origin}/`,
        image: `${origin}${ogImage.url}`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "pt-BR",
        publisher: { "@id": organizationId },
      },
    ],
  };
}
