import { z } from "zod";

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
  star: "Estrela",
  link: "Link",
};

export const MAX_LINKS = 12;

/** Endereço aceito: https/http, telefone, e-mail ou caminho do próprio site. Nunca `javascript:` e afins. */
export function normalizeLinkUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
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
export function defaultLinks(input: { phone: string | null | undefined; address: string | null | undefined; mapsQuery: string; instagramUrl: string | null | undefined; waMessage?: string }): LinkItem[] {
  const digits = (input.phone ?? "").replace(/\D/g, "");
  const links: LinkItem[] = [{ id: "menu", label: "Cardápio Online", hint: "Pedir pelo site", url: "/cardapio", icon: "menu", highlight: true }];
  if (digits) {
    const text = input.waMessage ?? "Olá! Vim pelo Instagram e gostaria de tirar uma dúvida.";
    links.push({ id: "whatsapp", label: "Atendimento via WhatsApp", hint: "Tire suas dúvidas", url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`, icon: "whatsapp", highlight: false });
  }
  if (input.address) {
    links.push({ id: "map", label: "Como Chegar", hint: "Google Maps", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(input.mapsQuery)}`, icon: "map", highlight: false });
  }
  if (input.instagramUrl) {
    const handle = input.instagramUrl.replace(/\/+$/, "").split("/").pop();
    links.push({ id: "instagram", label: "Nosso Instagram", hint: handle ? `@${handle}` : "Instagram", url: input.instagramUrl, icon: "instagram", highlight: false });
  }
  return links;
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
