/**
 * SEO de UMA loja, montado só com o cadastro dela (nome, nicho, cidade, categorias, logo) e com os campos opcionais
 * que o operador preenche no /super-admin (`tenants.seo`). Regra pura, sem banco.
 */
import type { Metadata } from "next";

import type { StoreBrand } from "../brand/store-brand";
import { NICHE_LABELS, resolveNiche } from "../store/niche";
import { normalizeHost, type HostTarget } from "../tenant/host";

/** O que fica gravado em `tenants.seo`; tudo opcional (vazio = texto gerado). */
export type StoredTenantSeo = {
  title?: string;
  description?: string;
  ogImageUrl?: string;
  /** Loja em rascunho ou inativa: no ar, mas fora dos buscadores. */
  hidden?: boolean;
};

export type TenantSeo = { title: string | null; description: string | null; ogImageUrl: string | null; hidden: boolean };

export const SEO_TITLE_MAX = 70;
export const SEO_DESCRIPTION_MAX = 200;

/** Lê o jsonb com tolerância a nulo e lixo. */
export function resolveTenantSeo(raw: unknown): TenantSeo {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const image = text(value.ogImageUrl);
  return {
    title: text(value.title),
    description: text(value.description),
    ogImageUrl: image && /^https:\/\//i.test(image) ? image : null,
    hidden: value.hidden === true,
  };
}

/** O que gravar: só campos preenchidos; nada preenchido = nulo. */
export function toStoredTenantSeo(input: { title: string; description: string; ogImageUrl: string; hidden: boolean }): StoredTenantSeo | null {
  const stored: StoredTenantSeo = {
    ...(input.title.trim() ? { title: input.title.trim() } : {}),
    ...(input.description.trim() ? { description: input.description.trim() } : {}),
    ...(input.ogImageUrl.trim() ? { ogImageUrl: input.ogImageUrl.trim() } : {}),
    ...(input.hidden ? { hidden: true } : {}),
  };
  return Object.keys(stored).length > 0 ? stored : null;
}

/**
 * Endereço canônico da loja. Domínio próprio cadastrado vence (o subdomínio automático aponta para ele); sem domínio
 * próprio vale o endereço acessado. A loja de marca própria preserva o endereço histórico (`flagshipUrl`, que pode
 * ter "www.") e recebe a canônica dele quando é servida por um endereço desconhecido.
 */
export function canonicalOrigin(input: {
  currentOrigin: string;
  target: HostTarget["kind"];
  primaryHost: string | null | undefined;
  flagship: boolean;
  flagshipUrl: string;
}): string {
  const current = new URL(input.currentOrigin);
  if (current.protocol === "http:") return current.origin;

  const flagshipOrigin = new URL(input.flagshipUrl).origin;
  const flagshipHost = normalizeHost(new URL(input.flagshipUrl).host);
  const primary = normalizeHost(input.primaryHost);

  if (primary) return input.flagship && primary === flagshipHost ? flagshipOrigin : `https://${primary}`;
  if (input.target === "SUBDOMAIN") return `https://${normalizeHost(current.host)}`;
  if (input.flagship) return flagshipOrigin;
  return current.origin;
}

/** O endereço acessado é o canônico (com ou sem "www.")? Endereço alternativo não publica sitemap. */
export function isCanonicalHost(currentOrigin: string, canonical: string): boolean {
  return normalizeHost(new URL(currentOrigin).host) === normalizeHost(new URL(canonical).host);
}

/** Corta no limite sem partir palavra. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > max / 2 ? space : cut.length).replace(/[\s,;:.]+$/, "")}…`;
}

function joinPt(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

export type SeoImage = { url: string; alt: string; width?: number; height?: number };

export type StoreSeoInput = {
  brand: StoreBrand;
  niche: string | null | undefined;
  /** "Cidade - UF" de atendimento; nula = não cita lugar. */
  city: string | null;
  /** Nomes das categorias ativas, na ordem do cardápio. */
  categories: string[];
  hasPhysicalAddress: boolean;
  logoUrl: string | null;
  primaryColor: string;
  seo: TenantSeo;
  /** Imagem editorial da loja de marca própria (as demais não têm). */
  flagshipImage?: SeoImage;
};

export type StoreSeo = {
  siteName: string;
  title: string;
  description: string;
  keywords: string[];
  image: SeoImage | null;
  /** true = imagem de capa (cartão grande); false = só o logo. */
  wideImage: boolean;
  themeColor: string;
  indexable: boolean;
};

export function buildStoreSeo(input: StoreSeoInput): StoreSeo {
  const { brand, seo } = input;
  const categories = [...new Set(input.categories.map((c) => c.trim()).filter(Boolean))].slice(0, 4);
  const specialty = NICHE_LABELS[resolveNiche(input.niche)].toLowerCase();

  let title = `${brand.name} — Cardápio Digital & Delivery`;
  const where = input.city ? ` em ${input.city}` : "";
  const menu = categories.length ? ` com ${joinPt(categories)}` : "";
  const how = input.hasPhysicalAddress ? "entrega ou retirada" : "entrega";
  let description = `${brand.name}: ${specialty}${where}. Cardápio digital${menu}. Peça online para ${how}.`;
  let keywords = [brand.name, `${brand.name} delivery`, `${brand.name} cardápio`, ...(input.city ? [`${specialty} ${input.city}`] : []), ...categories];

  /* A loja de marca própria mantém os textos editoriais do tema dela. */
  if (brand.flagship) {
    title = brand.title;
    description = brand.description;
    keywords = brand.keywords;
  }

  const custom: SeoImage | null = seo.ogImageUrl ? { url: seo.ogImageUrl, alt: brand.ogAlt } : null;
  const editorial = brand.flagship ? (input.flagshipImage ?? null) : null;
  const logo: SeoImage | null = input.logoUrl ? { url: input.logoUrl, alt: brand.ogAlt } : null;

  return {
    siteName: brand.name,
    title: seo.title ?? title,
    description: seo.description ?? (brand.flagship ? description : clip(description, SEO_DESCRIPTION_MAX)),
    keywords,
    image: custom ?? editorial ?? logo,
    wideImage: Boolean(custom ?? editorial),
    themeColor: input.primaryColor,
    indexable: !seo.hidden,
  };
}

function robotsFor(indexable: boolean) {
  return indexable ? { index: true, follow: true } : { index: false, follow: false };
}

function social(seo: StoreSeo, url: string, title: string, description: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", locale: "pt_BR", url, siteName: seo.siteName, title, description, ...(seo.image ? { images: [seo.image] } : {}) },
    twitter: { card: seo.wideImage ? "summary_large_image" : "summary", title, description, ...(seo.image ? { images: [seo.image.url] } : {}) },
  };
}

/** Base herdada por todas as páginas do endereço da loja (sem canonical: cada página pública declara a sua). */
export function buildStoreBaseMetadata(seo: StoreSeo, canonical: string, icons: Metadata["icons"]): Metadata {
  return {
    metadataBase: new URL(canonical),
    title: { default: seo.title, template: `%s | ${seo.siteName}` },
    description: seo.description,
    keywords: seo.keywords,
    applicationName: seo.siteName,
    icons,
    robots: robotsFor(seo.indexable),
    ...social(seo, `${canonical}/`, seo.title, seo.description),
  };
}

/** Metadados de uma página pública da loja. `/cardapio` é um atalho do mesmo cardápio: a canônica dele é "/". */
export function buildStorePageMetadata(
  seo: StoreSeo,
  canonical: string,
  page: { path: "/" | "/cardapio" | "/links"; title?: string; shareTitle?: string; description?: string },
): Metadata {
  const url = `${canonical}${page.path === "/cardapio" ? "/" : page.path}`;
  const description = page.description ?? seo.description;
  return {
    title: page.title ?? { absolute: seo.title },
    description,
    alternates: { canonical: url },
    robots: robotsFor(seo.indexable),
    ...social(seo, url, page.shareTitle ?? seo.title, description),
  };
}

export const STORE_PUBLIC_PATHS = ["/", "/cardapio", "/links"] as const;

export function buildStoreSitemap(canonical: string, lastModified: Date | undefined) {
  return STORE_PUBLIC_PATHS.map((path) => ({
    url: `${canonical}${path}`,
    ...(lastModified ? { lastModified } : {}),
    changeFrequency: "daily" as const,
    priority: path === "/" ? 1 : path === "/cardapio" ? 0.8 : 0.5,
  }));
}
