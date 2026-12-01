import type { HeroContent } from "./types";

/** Hero original da Passaporte Burguer. Também é o padrão de qualquer loja que ainda não tem conteúdo próprio. */
export const PASSPORT_HERO_CONTENT: HeroContent = {
  background: {
    src: "/backgorund-hero-828.webp",
    srcSet: "/backgorund-hero-828.webp 828w, /backgorund-hero-1600.webp 1600w, /backgorund-hero.min.webp 2752w",
    width: 2752,
    height: 1536,
  },
  headline: "O *MUNDO* EM\nCADA *MORDIDA*",
  subtitle: {
    short: "Hambúrgueres artesanais inspirados em cada país. Escolha seu próximo destino.",
    long: "Hambúrgueres artesanais inspirados na gastronomia de cada país, preparados com ingredientes típicos. Escolha seu próximo destino.",
  },
  features: [
    { title: "Voo Direto", subtitle: "Entrega rápida na sua porta" },
    { title: "Embarque Imediato", subtitle: "Retire no balcão sem filas" },
    { title: "Receitas Autorais", subtitle: "Ingredientes típicos selecionados" },
  ],
  route: { originCode: "MGA", originLabel: "Cozinha" },
  cardBrand: { word: "Passaporte", stampTop: "PASSAPORTE", stampBottom: "BURGUER" },
  cards: null,
};
