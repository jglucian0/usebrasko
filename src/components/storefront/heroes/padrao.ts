import type { CatalogCategory } from "@/core/schemas/product";
import { resolveNiche, type Niche } from "@/core/store/niche";

import type { HeroCardContent, HeroContent } from "./types";

/**
 * Hero PADRÃO de toda loja nova: o layout do Armazém Dona Luiza (cartão de pedido rápido com a sugestão do dia, sem
 * aviõezinhos), montado com o que a própria loja cadastrou (nome, nicho e categorias do cardápio). Sem foto de fundo:
 * as cores vêm do tema da loja. Quando o operador quiser um hero próprio, copia `armazem-dona-luiza.ts` para
 * `heroes/<slug>.ts`, troca os textos e as fotos e registra em `heroes/registry.ts`.
 *
 * A Passaporte NÃO usa este conteúdo (mantém o hero original, em `passaporte.ts`).
 */

type NicheCopy = {
  headline: string;
  subtitle: { short: string; long: string };
  features: HeroContent["features"];
};

const NICHE_COPY: Record<Niche, NicheCopy> = {
  HAMBURGUERIA: {
    headline: "HAMBÚRGUER *ARTESANAL*\nDO SEU *JEITO*",
    subtitle: {
      short: "Lanches feitos na hora, com ingredientes selecionados.",
      long: "Hambúrgueres artesanais feitos na hora, com ingredientes selecionados, direto para você.",
    },
    features: [
      { title: "Feito na Hora", subtitle: "Lanches preparados no momento do pedido", icon: "badge-check" },
      { title: "Retirada Sem Fila", subtitle: "Peça online e retire rápido no balcão", icon: "shopping-bag" },
      { title: "Entrega Local", subtitle: "Receba quentinho na sua porta", icon: "bike" },
    ],
  },
  PIZZARIA: {
    headline: "PIZZA *QUENTINHA*\nDO FORNO À SUA *MESA*",
    subtitle: {
      short: "Massa leve, ingredientes frescos e muito sabor.",
      long: "Pizzas de massa leve, ingredientes frescos e muito queijo, saindo do forno direto para você.",
    },
    features: [
      { title: "Saiu do Forno", subtitle: "Pizzas assadas na hora do pedido", icon: "badge-check" },
      { title: "Retirada Sem Fila", subtitle: "Peça online e retire rápido no balcão", icon: "shopping-bag" },
      { title: "Entrega Local", subtitle: "Receba quentinha na sua porta", icon: "bike" },
    ],
  },
  RESTAURANTE: {
    headline: "COMIDA *CASEIRA*\nFEITA NO *CAPRICHO*",
    subtitle: {
      short: "Pratos do dia, porções e marmitas preparados na hora.",
      long: "Pratos do dia, porções e marmitas preparados na hora, com tempero de casa e entrega direto para você.",
    },
    features: [
      { title: "Feito na Hora", subtitle: "Pratos preparados no dia", icon: "badge-check" },
      { title: "Retirada Sem Fila", subtitle: "Peça online e retire rápido no balcão", icon: "shopping-bag" },
      { title: "Entrega Local", subtitle: "Receba quentinho na sua porta", icon: "bike" },
    ],
  },
  CAFETERIA: {
    headline: "SABOR *ARTESANAL*\nEM CADA *PAUSA*",
    subtitle: {
      short: "Cafés especiais, salgados e lanches preparados na hora.",
      long: "Cafés especiais, salgados, lanches e muito mais, preparados na hora e direto para você.",
    },
    features: [
      { title: "Feito na Hora", subtitle: "Cafés e lanches preparados no dia", icon: "coffee" },
      { title: "Retirada Sem Fila", subtitle: "Peça online e retire rápido no balcão", icon: "shopping-bag" },
      { title: "Entrega Local", subtitle: "Receba quentinho na sua porta", icon: "bike" },
    ],
  },
};

/** Tons neutros dos carimbos dos cartões (combinam com qualquer tema). */
const CARD_ACCENTS = ["#C8A24E", "#B07A4A", "#8B6B3D"] as const;

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** As categorias que viram cartões: até `max`, só com produto disponível, preferindo as que já têm foto. */
export function pickHeroCategories(categories: CatalogCategory[], max = 3): CatalogCategory[] {
  const available = categories.filter((c) => c.products.some((p) => p.isAvailable));
  const withPhoto = available.filter((c) => c.products.some((p) => p.isAvailable && p.imageUrl));
  const rest = available.filter((c) => !withPhoto.includes(c));
  return [...withPhoto, ...rest].slice(0, max);
}

function codeOf(name: string): string {
  const letters = normalize(name).replace(/[^a-z]/g, "").slice(0, 3).toUpperCase();
  return letters.length === 3 ? letters : (letters + "XXX").slice(0, 3);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

export type DefaultHeroInput = {
  /** Nome da loja. */
  name: string;
  niche?: string | null;
  categories: CatalogCategory[];
};

/** Conteúdo do hero padrão de uma loja nova (puro: mesmo cardápio, mesmo resultado). */
export function buildDefaultStoreHero({ name, niche, categories }: DefaultHeroInput): HeroContent {
  const copy = NICHE_COPY[resolveNiche(niche)];
  const store = name.trim() || "Loja";
  const picked = pickHeroCategories(categories);

  const cards: HeroCardContent[] =
    picked.length > 0
      ? picked.map((category, i) => ({
          destination: {
            id: `cat-${category.id}`,
            code: codeOf(category.name),
            cardTitle: category.name.toUpperCase().slice(0, 18),
            city: category.name,
            country: store,
            accent: CARD_ACCENTS[i % CARD_ACCENTS.length],
            stamp: { top: store.toUpperCase().slice(0, 22), middle: category.name.toUpperCase().slice(0, 14), bottom: "" },
            tagline: "",
            ingredients: [],
          },
          artworkUrl: null,
          productMatch: category.name,
        }))
      : [
          {
            destination: {
              id: "cat-cardapio",
              code: codeOf(store),
              cardTitle: "CARDÁPIO",
              city: "Cardápio",
              country: store,
              accent: CARD_ACCENTS[0],
              stamp: { top: store.toUpperCase().slice(0, 22), middle: "CARDÁPIO", bottom: "" },
              tagline: "",
              ingredients: [],
            },
            artworkUrl: null,
          },
        ];

  return {
    background: null,
    planeTrails: false,
    quickOrder: true,
    quickOrderCategories: picked.map((c) => normalize(c.name)),
    carouselTitle: "Destaques da Casa",
    carouselSubtitle: picked.length > 0 ? `(${joinNames(picked.map((c) => c.name))})` : "",
    headline: copy.headline,
    subtitle: copy.subtitle,
    features: copy.features,
    route: { originCode: codeOf(store), originLabel: store },
    cardBrand: { word: store, stampTop: store.toUpperCase().slice(0, 22), stampBottom: "", showStamps: false },
    cards,
  };
}
