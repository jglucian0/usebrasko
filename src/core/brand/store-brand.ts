/**
 * Marca de uma loja nas telas públicas (SEO, rodapé, links, termos, apps). Regra PURA, sem banco.
 *
 * A loja "de marca própria" (a Passaporte Burguer, `DEFAULT_TENANT_SLUG`) mantém os textos escritos à mão. Toda outra
 * loja recebe textos gerados a partir do que ela mesma cadastrou (nome, endereço), sem citar outra marca.
 */

export type StoreBrandInput = {
  name: string;
  slug: string;
  address: string | null;
  /** @ do Instagram cadastrado pela loja (tenants.instagram_handle); a marca própria usa o texto fixo. */
  instagramHandle?: string | null;
  /** true = loja de marca própria (textos editoriais fixos). */
  flagship: boolean;
};

export type StoreBrand = {
  name: string;
  slug: string;
  flagship: boolean;
  /** Título da página inicial e do compartilhamento. */
  title: string;
  description: string;
  keywords: string[];
  ogAlt: string;
  /** Frase curta sob o nome (rodapé, página de links). Nula = não mostra. */
  slogan: string | null;
  /** Texto curto de apresentação do rodapé. */
  about: string;
  /** Instagram da loja; nulo = sem botão. */
  instagramUrl: string | null;
  /** Endereço de exibição; nulo = não mostra. */
  address: string | null;
  /** Consulta para o Google Maps ("Nome + endereço"). */
  mapsQuery: string;
  /** Razão social/nome nos termos e na política. */
  legalCompany: string;
  /** CNPJ de exibição; nulo = não mostra. */
  cnpj: string | null;
  /** Nome do app instalado do entregador/garçom. */
  appShortName: string;
};

export const FLAGSHIP_TEXT = {
  title: "Passaporte Burguer | Hamburgueria Artesanal e Smash Delivery em Maringá - PR",
  description:
    "Hamburgueria artesanal em Maringá-PR (Zona 07): smash burgers com ingredientes típicos de cada país. Peça delivery ou retire no balcão sem fila no Passaporte Burguer.",
  keywords: [
    "hamburgueria Maringá",
    "smash burger Maringá",
    "hambúrguer artesanal Maringá",
    "delivery de hambúrguer Maringá",
    "hamburgueria Zona 07",
    "hamburgueria delivery Maringá PR",
    "Passaporte Burguer",
    "smash burger artesanal",
    "retirada hamburgueria Maringá",
  ],
  ogAlt: "Passaporte Burguer — hamburgueria artesanal e smash delivery em Maringá-PR",
  slogan: "Não precisa de visto, só de vontade de saborear!",
  about: "Hambúrgueres artesanais inspirados na gastronomia mundial, preparados na hora com ingredientes selecionados.",
  instagramUrl: "https://www.instagram.com/passaporteburguer",
  address: "Av. São Paulo, 123 - Zona 07, Maringá - PR",
  cnpj: "48.678.564/0001-04",
} as const;

function cleanAddress(address: string | null): string | null {
  const text = address?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

import { instagramUrl } from "@/core/storefront/hero";

export function buildStoreBrand(input: StoreBrandInput): StoreBrand {
  const name = input.name.trim() || "Loja";
  const address = cleanAddress(input.address);

  if (input.flagship) {
    return {
      name,
      slug: input.slug,
      flagship: true,
      title: FLAGSHIP_TEXT.title,
      description: FLAGSHIP_TEXT.description,
      keywords: [...FLAGSHIP_TEXT.keywords],
      ogAlt: FLAGSHIP_TEXT.ogAlt,
      slogan: FLAGSHIP_TEXT.slogan,
      about: FLAGSHIP_TEXT.about,
      instagramUrl: FLAGSHIP_TEXT.instagramUrl,
      address: address ?? FLAGSHIP_TEXT.address,
      mapsQuery: `${name} ${address ?? FLAGSHIP_TEXT.address}`,
      legalCompany: name,
      cnpj: FLAGSHIP_TEXT.cnpj,
      appShortName: "Passaporte Entregas",
    };
  }

  const where = address ? ` em ${address}` : "";
  return {
    name,
    slug: input.slug,
    flagship: false,
    title: `${name} | Cardápio online e delivery`,
    description: `Peça no ${name}${where}: cardápio online com entrega e retirada, sem fila.`,
    keywords: [name, `${name} delivery`, `${name} cardápio`, "delivery", "cardápio online"],
    ogAlt: `${name} — cardápio online e delivery`,
    slogan: null,
    about: `Faça seu pedido online no ${name}: entrega ou retirada, com acompanhamento em tempo real.`,
    instagramUrl: instagramUrl(input.instagramHandle),
    address,
    mapsQuery: address ? `${name} ${address}` : name,
    legalCompany: name,
    cnpj: null,
    appShortName: name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name,
  };
}

/** Marca da plataforma, usada no painel das lojas que não têm marca própria e no painel único. */
export const PLATFORM_BRAND = { name: "Brasko", slogan: "do pedido ao lucro" } as const;

/** Painel, login, erro e apps da equipe usam a marca da loja só no plano "marca própria" (white label); as demais veem a da plataforma. */
export function panelUsesOwnBrand(whiteLabel: boolean): boolean {
  return whiteLabel;
}

/** Endereço público (https, exceto localhost) a partir do host da requisição; nulo se o host não serve. */
export function originFromHost(host: string | null | undefined): string | null {
  const clean = (host ?? "").trim().toLowerCase();
  if (!clean || !/^[a-z0-9.-]+(:\d{1,5})?$/.test(clean)) return null;
  const name = clean.split(":")[0];
  const local = name === "localhost" || name.endsWith(".localhost") || /^\d+\.\d+\.\d+\.\d+$/.test(name);
  return `${local ? "http" : "https"}://${clean}`;
}

/** "Rua A, 10 - Centro, Maringá - PR" -> "Maringá - PR"; sem UF no fim, não adivinha (nulo). */
export function cityFromAddress(address: string | null | undefined): string | null {
  const text = (address ?? "").replace(/\s+/g, " ").trim();
  const match = /([^,\-–]+?)\s*[-–/,]\s*([A-Za-z]{2})\s*$/.exec(text);
  if (!match) return null;
  const city = match[1].trim();
  return city.length >= 2 ? `${city} - ${match[2].toUpperCase()}` : null;
}

/** Dados de contato dos termos e da política de privacidade. */
export type LegalContact = {
  company: string;
  cnpj: string | null;
  /** Cidade para o foro e a identificação; nulo = o texto usa só o foro do consumidor. */
  city: string | null;
  instagram: string | null;
  /** WhatsApp da loja (só dígitos, com DDI); nulo = sem botão. */
  whatsapp: string | null;
  /** Nome da área do cliente nos textos: "Meu Passaporte" na marca própria, "Meus pedidos" nas demais. */
  accountArea: string;
};

export function legalContactFromBrand(brand: StoreBrand, whatsapp: string | null | undefined): LegalContact {
  const digits = (whatsapp ?? "").replace(/\D/g, "");
  return {
    company: brand.legalCompany,
    cnpj: brand.cnpj,
    city: cityFromAddress(brand.address),
    instagram: brand.instagramUrl,
    whatsapp: digits ? (digits.startsWith("55") ? digits : `55${digits}`) : null,
    accountArea: brand.flagship ? "Meu Passaporte" : "Meus pedidos",
  };
}
