import { z } from "zod";

import { summarizeOpeningHours } from "./hours-summary";
import { resolveNiche, type Niche } from "./niche";
import type { OpeningHours } from "./opening-hours";
import { PASSPORT_LINKS_PRESET } from "../themes/passport-travel/identity";

/**
 * Página de links da loja (`/links`, a "linktree" da bio do Instagram). Regra PURA.
 * Sem configuração salva a página mostra os links automáticos (cardápio, WhatsApp, como chegar, Instagram); depois que
 * o dono salva, a lista dele vale por inteiro (editar, apagar, reordenar, adicionar, por exemplo grupos de WhatsApp).
 */
export const LINK_ICONS = ["menu", "whatsapp", "group", "map", "instagram", "phone", "star", "link"] as const;
export type LinkIcon = (typeof LINK_ICONS)[number];

export const LINK_ICON_LABELS: Record<LinkIcon, string> = {
  menu: "Cardápio",
  whatsapp: "WhatsApp",
  group: "Grupo / comunidade",
  map: "Localização",
  instagram: "Instagram",
  phone: "Telefone",
  star: "Avaliação (estrela)",
  link: "Link",
};

export const MAX_LINKS = 12;

/**
 * Endereços DINÂMICOS: o link guarda só a referência e a página usa o dado atual de Configurações → Loja (fonte única).
 * Trocar o telefone ou o endereço lá atualiza os links sem editar a página.
 */
export const STORE_WHATSAPP_LINK = "loja:whatsapp";
export const STORE_MAP_LINK = "loja:mapa";
const WHATSAPP_TEXT = "Olá! Vim pelo Instagram e gostaria de tirar uma dúvida.";

/** Endereço aceito: https/http, telefone, e-mail ou caminho do próprio site. Nunca `javascript:` e afins. */
export function normalizeLinkUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  if (text === STORE_WHATSAPP_LINK || text === STORE_MAP_LINK) return text;
  if (text.startsWith("/") && !text.startsWith("//")) return text;
  if (/^(tel:|mailto:)/i.test(text)) return text.length > 7 ? text : null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    try {
      const url = new URL(text);
      return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
    } catch {
      return null;
    }
  }
  // "chat.whatsapp.com/abc" sem o https: completa.
  if (/^[^\s/]+\.[a-z]{2,}(\/|$)/i.test(text)) return normalizeLinkUrl(`https://${text}`);
  return null;
}

const linkSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1, "Dê um título ao link.").max(40, "Título com até 40 letras."),
  hint: z.string().trim().max(60, "Subtítulo com até 60 letras.").default(""),
  url: z.string().trim().max(500, "Endereço muito longo."),
  icon: z.enum(LINK_ICONS).default("link"),
  highlight: z.boolean().default(false),
});
export type LinkItem = z.infer<typeof linkSchema>;

export const linksPageSchema = z.object({
  /** Foto/logo da página; nulo = logo do cardápio. */
  avatarUrl: z.string().max(500).nullable().default(null),
  /** Textos do cabeçalho (opcionais; nulo = o texto automático da loja). */
  title: z.string().trim().max(80).nullable().default(null),
  tagline: z.string().trim().max(90).nullable().default(null),
  locationLine: z.string().trim().max(120).nullable().default(null),
  infoLine: z.string().trim().max(120).nullable().default(null),
  links: z.array(linkSchema).max(MAX_LINKS, `No máximo ${MAX_LINKS} links.`),
});
export type LinksPage = z.infer<typeof linksPageSchema>;

/** Valida o que veio do painel: normaliza cada endereço e recusa o inválido apontando QUAL link. */
export function parseLinksPageInput(input: unknown): { ok: true; data: LinksPage } | { ok: false; error: string } {
  const parsed = linksPageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const links: LinkItem[] = [];
  for (const link of parsed.data.links) {
    const url = normalizeLinkUrl(link.url);
    if (!url) return { ok: false, error: `O endereço do link "${link.label}" não é válido. Use um link completo (https://…).` };
    links.push({ ...link, url });
  }
  const blank = (v: string | null) => (v && v.trim() ? v.trim() : null);
  const { title, tagline, locationLine, infoLine } = parsed.data;
  return { ok: true, data: { avatarUrl: parsed.data.avatarUrl, title: blank(title), tagline: blank(tagline), locationLine: blank(locationLine), infoLine: blank(infoLine), links } };
}

/** Lê do banco. Nulo ou inválido = sem configuração (usa os links automáticos). */
export function resolveLinksPage(raw: unknown): LinksPage | null {
  const parsed = linksPageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Links automáticos de uma loja (o ponto de partida do editor e o que a página mostra sem configuração). */
export function defaultLinks(input: { phone: string | null | undefined; address: string | null | undefined; instagramUrl: string | null | undefined }): LinkItem[] {
  const links: LinkItem[] = [{ id: "menu", label: "Cardápio Online", hint: "Pedir pelo site", url: "/cardapio", icon: "menu", highlight: true }];
  if ((input.phone ?? "").replace(/\D/g, "")) {
    links.push({ id: "whatsapp", label: "Atendimento via WhatsApp", hint: "Tire suas dúvidas", url: STORE_WHATSAPP_LINK, icon: "whatsapp", highlight: false });
  }
  if (input.address) links.push({ id: "map", label: "Como Chegar", hint: "Google Maps", url: STORE_MAP_LINK, icon: "map", highlight: false });
  if (input.instagramUrl) {
    const handle = input.instagramUrl.replace(/\/+$/, "").split("/").pop();
    links.push({ id: "instagram", label: "Nosso Instagram", hint: handle ? `@${handle}` : "Instagram", url: input.instagramUrl, icon: "instagram", highlight: false });
  }
  return links;
}

/**
 * A página de uma loja: o que o dono salvou ou o ponto de partida dela. A de marca própria parte do conteúdo que já
 * estava no ar (tema PASSPORT_TRAVEL), agora editável como o de qualquer loja.
 */
export function storeLinksPage(
  saved: unknown,
  store: { flagship: boolean; phone: string | null | undefined; address: string | null | undefined; instagramUrl: string | null | undefined },
): LinksPage {
  const own = resolveLinksPage(saved);
  if (own) return own;
  if (store.flagship) return linksPageSchema.parse(PASSPORT_LINKS_PRESET);
  return linksPageSchema.parse({ links: defaultLinks(store) });
}

/** Troca as referências pelo dado atual. Sem telefone, o link some; sem endereço físico, nada de mapa. */
export function resolveStoreLinks(links: readonly LinkItem[], store: { phone: string | null | undefined; mapsQuery: string; hasPhysicalAddress: boolean }): LinkItem[] {
  const digits = (store.phone ?? "").replace(/\D/g, "");
  return links.flatMap((link) => {
    if (!store.hasPhysicalAddress && (link.icon === "map" || link.url === STORE_MAP_LINK)) return [];
    if (link.url === STORE_MAP_LINK) return [{ ...link, url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.mapsQuery)}` }];
    if (link.url !== STORE_WHATSAPP_LINK) return [link];
    if (!digits) return [];
    const number = digits.length <= 11 ? `55${digits}` : digits;
    return [{ ...link, url: `https://wa.me/${number}?text=${encodeURIComponent(WHATSAPP_TEXT)}` }];
  });
}

const GOOGLE_HOSTS = /^(?:(?:[a-z0-9-]+\.)*google\.com(?:\.br)?|g\.page|maps\.app\.goo\.gl|goo\.gl)$/;
/** Endereços que só servem para avaliar: valem qualquer que seja o ícone. */
const WRITE_REVIEW = /\/local\/writereview|^https:\/\/g\.page\/r\/|\/review\/?(?:\?|$)/i;

function isGoogleUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && GOOGLE_HOSTS.test(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * O link de avaliação no Google cadastrado em /links, ou nulo. Vale um endereço do Google que seja de avaliar, ou que
 * o dono marcou como avaliação (ícone de estrela, ou "avaliar/avaliação" no texto). Um "Como chegar" no mapa não conta.
 */
export function findReviewUrl(links: readonly LinkItem[]): string | null {
  const google = links.filter((l) => isGoogleUrl(l.url));
  const found =
    google.find((l) => WRITE_REVIEW.test(l.url)) ??
    google.find((l) => l.icon === "star") ??
    google.find((l) => /avali/i.test(`${l.label} ${l.hint}`));
  return found?.url ?? null;
}

export type LinksPlaceholders = { title: string; tagline: string; locationLine: string; infoLine: string; groupLabel: string };

const TAGLINES: Record<Niche, string> = {
  HAMBURGUERIA: "Hambúrguer artesanal no capricho 🍔",
  PIZZARIA: "Pizza quentinha, do forno à sua mesa 🍕",
  RESTAURANTE: "Comida de verdade, feita na hora 🍽️",
  CAFETERIA: "Cafés especiais e lanches artesanais ☕",
};

/** Exemplos dos campos do editor, montados com o cadastro da PRÓPRIA loja (nunca com dados de outra). */
export function linksPlaceholders(input: { name: string; niche: Niche | string | null | undefined; address: string | null | undefined; openingHours: OpeningHours }): LinksPlaceholders {
  const name = input.name.trim();
  /* Os fechados vêm por último: se a 1ª linha é "Fechado", não há dia aberto para citar. */
  const hours = summarizeOpeningHours(input.openingHours)[0];
  return {
    title: name,
    tagline: TAGLINES[resolveNiche(input.niche)],
    locationLine: input.address?.trim() || "Rua, número - Bairro • Cidade - UF",
    infoLine: hours && !hours.endsWith("Fechado") ? `Retirada & Delivery • ${hours}` : "Retirada & Delivery",
    groupLabel: `Grupo ${name} 💚`,
  };
}

/** Endereço do próprio site (não abre aba nova). */
export function isInternalLink(url: string): boolean {
  return url.startsWith("/") && !url.startsWith("//");
}

/** Id novo e curto para um link criado no editor. */
export function newLinkId(existing: readonly string[]): string {
  let n = existing.length + 1;
  while (existing.includes(`l${n}`)) n += 1;
  return `l${n}`;
}
