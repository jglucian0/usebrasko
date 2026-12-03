import type { StoreBrand } from "@/core/brand/store-brand";
import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import { formatClock } from "@/core/store/hours-summary";
import { DEFAULT_TIME_ZONE, type OpeningHours } from "@/core/store/opening-hours";
import { storePhrases } from "../store/store-article";

/**
 * Regra PURA do cabeçalho (Hero) da vitrine: tema, paleta derivada da cor da loja, textos padrão, destaques do leque
 * e textos das informações operacionais. Nada de React nem banco aqui, para testar sem renderizar.
 */

/* ------------------------------- Tema -------------------------------- */

export type HeroTheme = "PASSPORT_TRAVEL" | "STANDARD_SHOWCASE";

/**
 * Tema do hero da loja. O padrão de TODAS as lojas é o hero original (PASSPORT_TRAVEL); a vitrine nova
 * (STANDARD_SHOWCASE) só aparece quando o tema é escolhido de propósito (tenants.hero_theme).
 */
export function resolveHeroTheme(stored: string | null | undefined): HeroTheme {
  return stored === "STANDARD_SHOWCASE" ? "STANDARD_SHOWCASE" : "PASSPORT_TRAVEL";
}

/* ------------------------------ Paleta ------------------------------- */

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return [245, 166, 35];
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

const toCss = ([r, g, b]: Rgb) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Fundo escuro (tom profundo da cor da loja) e o brilho radial suave que sai dela. */
export function showcasePalette(primaryColor: string): { base: string; baseDeep: string; glow: string } {
  const primary = parseHex(primaryColor);
  const black: Rgb = [0, 0, 0];
  const [r, g, b] = primary;
  return {
    base: toCss(mix(primary, black, 0.86)),
    baseDeep: toCss(mix(primary, black, 0.93)),
    glow: `radial-gradient(60% 70% at 78% 30%, rgba(${r}, ${g}, ${b}, 0.28) 0%, rgba(${r}, ${g}, ${b}, 0) 70%)`,
  };
}

/** Fundo do card sem foto: tons terrosos harmônicos com a cor da loja (varia por posição para os cards não ficarem iguais). */
export function artGradient(primaryColor: string, variant: number): string {
  const primary = parseHex(primaryColor);
  const earth: Rgb[] = [
    [196, 164, 124],
    [168, 120, 84],
    [226, 208, 172],
  ];
  const tone = earth[((variant % earth.length) + earth.length) % earth.length];
  return `linear-gradient(150deg, ${toCss(mix(primary, tone, 0.45))} 0%, ${toCss(mix(primary, [20, 24, 18], 0.35))} 100%)`;
}

/* ------------------------------- Textos ------------------------------ */

export type HeroCopy = { badge: string | null; title: string; subtitle: string };

/** Selo, título e subtítulo da vitrine: o que a loja cadastrou ou, no vazio, um padrão neutro com o nome dela. */
export function heroCopy(
  input: { heroBadgeText?: string | null; heroTitle?: string | null; heroSubtitle?: string | null },
  brand: Pick<StoreBrand, "name" | "about">,
): HeroCopy {
  const clean = (v: string | null | undefined) => v?.replace(/\s+/g, " ").trim() || null;
  return {
    badge: clean(input.heroBadgeText),
    title: clean(input.heroTitle) ?? `Peça online ${storePhrases(brand.name).at}`,
    subtitle: clean(input.heroSubtitle) ?? brand.about,
  };
}

/** "R$ 10,00" ou "Sem mínimo". */
export function formatMinOrder(cents: number | null | undefined): string {
  if (!cents || cents <= 0) return "Sem mínimo";
  return `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "@loja", "loja", "instagram.com/loja/" ou a URL completa -> "loja"; inválido = nulo. */
export function normalizeInstagramHandle(value: string | null | undefined): string | null {
  let text = (value ?? "").trim();
  if (!text) return null;
  text = text.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^instagram\.com\//i, "");
  text = text.split(/[/?#]/)[0].replace(/^@+/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(text) ? text : null;
}

export function instagramUrl(handle: string | null | undefined): string | null {
  const clean = normalizeInstagramHandle(handle);
  return clean ? `https://www.instagram.com/${clean}` : null;
}

/* ------------------------------ Horário ------------------------------ */

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function localClock(now: Date, timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return { day: WEEKDAY_INDEX[weekday] ?? 0, minutes: hour * 60 + minute };
}

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Horário do dia: "Hoje até 19h". Loja aberta na madrugada por um expediente que virou o dia usa o fechamento DESSE
 * expediente. Dia sem expediente = "Fechado hoje"; sem horário nenhum = nulo.
 */
export function todayHoursLabel(openingHours: OpeningHours | null | undefined, now: Date = new Date(), timeZone: string = DEFAULT_TIME_ZONE): string | null {
  if (!openingHours) return null;
  const { day, minutes } = localClock(now, timeZone);
  const key = (d: number) => String(((d % 7) + 7) % 7) as keyof OpeningHours;

  const yesterday = openingHours[key(day - 1)];
  if (yesterday?.enabled && yesterday.open && yesterday.close && toMinutes(yesterday.close) < toMinutes(yesterday.open) && minutes < toMinutes(yesterday.close)) {
    return `Hoje até ${formatClock(yesterday.close)}`;
  }

  const today = openingHours[key(day)];
  if (!today?.enabled || !today.open || !today.close) {
    return Object.values(openingHours).some((d) => d?.enabled) ? "Fechado hoje" : null;
  }
  return `Hoje até ${formatClock(today.close)}`;
}

/* ------------------------- Destaques e leque -------------------------- */

export type ShowcaseItem = { product: CatalogProduct; categoryName: string };

export const MAX_SHOWCASE_ITEMS = 5;

/**
 * Produtos do leque: os marcados como destaque e disponíveis; se não houver nenhum, os primeiros ativos do cardápio.
 * Quando há poucos destaques, completa com ativos até o mínimo de 3 (quando o cardápio tem), sem repetir.
 */
export function pickShowcaseItems(categories: CatalogCategory[], limit: number = MAX_SHOWCASE_ITEMS): ShowcaseItem[] {
  const featured: ShowcaseItem[] = [];
  const others: ShowcaseItem[] = [];
  const seen = new Set<string>();
  for (const category of categories) {
    for (const product of category.products) {
      if (!product.isAvailable || seen.has(product.id)) continue;
      seen.add(product.id);
      (product.isFeatured ? featured : others).push({ product, categoryName: category.name });
    }
  }
  const items = [...featured];
  for (const item of others) {
    if (items.length >= Math.max(3, featured.length === 0 ? limit : 0)) break;
    items.push(item);
  }
  return items.slice(0, limit);
}

export type FanSlot = "left" | "center" | "right";

/** Cartões visíveis do leque em torno do ativo (o do meio é o ativo; as pontas só existem se houver vizinho). */
export function fanSlots(total: number, active: number): { index: number; slot: FanSlot }[] {
  const slots: { index: number; slot: FanSlot }[] = [];
  if (total <= 0) return slots;
  if (active - 1 >= 0) slots.push({ index: active - 1, slot: "left" });
  if (active + 1 < total) slots.push({ index: active + 1, slot: "right" });
  slots.push({ index: active, slot: "center" });
  return slots;
}

/** Transformação de cada posição do leque: laterais giram ±6° e recuam; o central fica em destaque. */
export function fanTransform(slot: FanSlot): string {
  if (slot === "left") return "translateX(-58%) rotate(-6deg) scale(0.86)";
  if (slot === "right") return "translateX(58%) rotate(6deg) scale(0.86)";
  return "translateX(0) rotate(0deg) scale(1)";
}

/* ------------------------- Ilustração sem foto ------------------------- */

export type ArtKind = "coffee" | "leaf" | "bakery" | "jar";

const ART_RULES: { kind: ArtKind; test: RegExp }[] = [
  { kind: "coffee", test: /caf[eé]|espresso|cappuccino|latte|expresso|moka|chocolate quente|\bch[aá]\b|bebida quente/i },
  { kind: "leaf", test: /kombucha|natural|suco|vegano|vegetariano|salada|folha|fit|saud[aá]vel|bebida|refrigerante|[aá]gua/i },
  { kind: "bakery", test: /croissant|p[aã]o|salgado|lanche|sandu[ií]che|torta|bolo|doce|assad|pastel|empada|biscoito|cookie|brownie/i },
];

/** Ilustração do card sem foto, escolhida pela categoria e pelo nome do produto. */
export function artKindFor(categoryName: string, productName: string): ArtKind {
  const text = `${productName} ${categoryName}`;
  return ART_RULES.find((r) => r.test.test(text))?.kind ?? "jar";
}
