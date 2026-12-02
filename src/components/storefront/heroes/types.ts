import type { Destination } from "../destinations";

/** Um cartão do carrossel do hero. */
export type HeroCardContent = {
  /** Código, cidade, título do cartão, cor e carimbo exibidos no bilhete de embarque e no cartão. */
  destination: Destination;
  /** Imagem pronta do cartão (ex.: "/heroes/minha-loja/card-1.webp", 509×801). Nulo = cartão desenhado com texto. */
  artworkUrl: string | null;
  /** Trecho do nome do produto ou da categoria que liga o cartão a um item do cardápio (foto e botão "Pedir"). */
  productMatch?: string;
};

/**
 * Conteúdo do hero de UMA loja: tudo o que muda de uma loja para outra. É montado à mão pelo operador em
 * `heroes/<slug>.ts` (nada disso é editável pelo dono da loja). Fotos ficam em `public/heroes/<slug>/`.
 */
export type HeroContent = {
  /** Foto de fundo. `srcSet` lista as larguras (ex.: "/heroes/x/bg-828.webp 828w, /heroes/x/bg-1600.webp 1600w"). Nulo = sem foto (fundo nas cores do tema, com um brilho do destaque). */
  background: { src: string; srcSet: string; width: number; height: number } | null;
  /** Título. `*palavra*` vira destaque; quebra de linha vira nova linha. */
  headline: string;
  /** Subtítulo: versão curta (celular) e longa (computador). */
  subtitle: { short: string; long: string };
  /** Os 3 diferenciais da base do hero (os ícones são fixos por posição). */
  features: [HeroFeature, HeroFeature, HeroFeature];
  /** Origem exibida no bilhete de embarque (código grande + rótulo). */
  route: { originCode: string; originLabel: string };
  /** Selos do cartão desenhado (quando não há `artworkUrl`). `showStamps: false` tira o "PROVADO" e o carimbo redondo dos cantos. */
  cardBrand: { word: string; stampTop: string; stampBottom: string; showStamps?: boolean };
  /** Cartões do carrossel. Nulo = os destinos padrão, montados com os produtos do cardápio. */
  cards: HeroCardContent[] | null;
  /** Aviõezinhos tracejados ao redor do carrossel (identidade da Passaporte). Padrão: ligado; `false` = sem. */
  planeTrails?: boolean;
  /** Troca o bilhete de rota (código ✈ destino) por busca rápida + atalhos de categoria. Padrão: desligado (Passaporte). */
  quickOrder?: boolean;
  /** Com `quickOrder`: a "Sugestão da casa" gira por dia entre os produtos das categorias cujo nome contém um destes trechos (sem acento/caixa). Vazio = primeiro produto com foto. */
  quickOrderCategories?: string[];
  /** Título e subtítulo acima do carrossel. Vazio = padrão da Passaporte ("Destinos" / "(Hambúrgueres)"). */
  carouselTitle?: string;
  carouselSubtitle?: string;
};

/** Ícones aceitos nos diferenciais. Sem `icon`, vale o padrão da posição (avião, sacola, selo). */
export type HeroFeatureIcon = "plane" | "coffee" | "shopping-bag" | "badge-check" | "check-circle" | "bike";

export type HeroFeature = { title: string; subtitle: string; icon?: HeroFeatureIcon };
