import type { HeroContent } from "./types";

/**
 * Hero do Armazém Dona Luiza. Edite os textos aqui; para trocar fotos, coloque os arquivos em
 * `public/heroes/armazem-dona-luiza/` e aponte os caminhos abaixo (ex.: "/heroes/armazem-dona-luiza/fundo-1600.webp").
 * Enquanto não houver foto própria, o fundo e os cartões usam o desenho padrão.
 */
export const ARMAZEM_DONA_LUIZA_HERO: HeroContent = {
  background: {
    src: "/heroes/armazemdonaluiza/backgorund-hero-828.webp",
    srcSet:
      "/heroes/armazemdonaluiza/backgorund-hero-828.webp 828w, /heroes/armazemdonaluiza/backgorund-hero-1600.webp 1600w, /heroes/armazemdonaluiza/backgorund-hero.min.webp 2752w",
    width: 2752,
    height: 1536,
  },
  planeTrails: false,
  quickOrder: true,
  quickOrderCategories: ["cafe", "assad"],
  carouselTitle: "Destaques da Casa",
  carouselSubtitle: "(Cafés, Assados & Naturais)",
  headline: "SABOR *ARTESANAL*\nEM CADA *PAUSA*",
  subtitle: {
    short: "Cafés especiais, salgados assados na hora e lanches naturais.",
    long: "Cafés especiais, salgados assados na hora, lanches naturais e kombuchas selecionadas direto para você.",
  },
  features: [
    { title: "Feito na Hora", subtitle: "Cafés e assados preparados no dia", icon: "coffee" },
    { title: "Retirada Sem Fila", subtitle: "Peça online e retire rápido no balcão", icon: "shopping-bag" },
    { title: "Entrega Local", subtitle: "Receba quentinho na sua porta", icon: "bike" },
  ],
  route: { originCode: "ADL", originLabel: "Armazém" },
  cardBrand: { word: "Armazém", stampTop: "ARMAZÉM", stampBottom: "DONA LUIZA", showStamps: false },
  /* Cada cartão liga-se a um produto/categoria do cardápio pelo trecho do nome (`productMatch`). */
  cards: [
    {
      destination: {
        id: "adl-cafes",
        code: "CAF",
        cardTitle: "CAFÉS",
        city: "Cafés Especiais",
        country: "Armazém Dona Luiza",
        accent: "#8FA876",
        stamp: { top: "ARMAZÉM", middle: "CAFÉS", bottom: "DONA LUIZA" },
        tagline: "Grãos selecionados, preparados na hora.",
        ingredients: [],
      },
      artworkUrl: null,
      productMatch: "cappuccino",
    },
    {
      destination: {
        id: "adl-assados",
        code: "ASS",
        cardTitle: "ASSADOS",
        city: "Assados",
        country: "Armazém Dona Luiza",
        accent: "#B07A4A",
        stamp: { top: "ARMAZÉM", middle: "ASSADOS", bottom: "DONA LUIZA" },
        tagline: "Salgados quentinhos, saindo do forno.",
        ingredients: [],
      },
      artworkUrl: null,
      productMatch: "pão de queijo",
    },
    {
      destination: {
        id: "adl-kombuchas",
        code: "KOM",
        cardTitle: "KOMBUCHAS",
        city: "Kombuchas",
        country: "Armazém Dona Luiza",
        accent: "#6B8F5E",
        stamp: { top: "ARMAZÉM", middle: "KOMBUCHAS", bottom: "DONA LUIZA" },
        tagline: "Fermentadas e geladas, direto da geladeira.",
        ingredients: [],
      },
      artworkUrl: null,
      productMatch: "kombucha",
    },
  ],
};
