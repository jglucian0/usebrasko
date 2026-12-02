import { z } from "zod";

/**
 * Nicho da loja (definido pelo operador no /super-admin). Ajusta o vocabulário dos textos padrão do bot: o que o cliente
 * pede (lanche, pizza, prato, café) e a frase de abertura ("a chapa está quente", "o forno está aceso"...). Regra pura.
 */
export const NICHES = ["HAMBURGUERIA", "PIZZARIA", "RESTAURANTE", "CAFETERIA"] as const;
export type Niche = (typeof NICHES)[number];

export const DEFAULT_NICHE: Niche = "HAMBURGUERIA";

export const NICHE_LABELS: Record<Niche, string> = {
  HAMBURGUERIA: "Hamburgueria",
  PIZZARIA: "Pizzaria",
  RESTAURANTE: "Restaurante",
  CAFETERIA: "Cafeteria",
};

export const nicheSchema = z.enum(NICHES);

/** Aceita nulo/lixo vindo do banco e cai na hamburgueria (o padrão histórico do sistema). */
export function resolveNiche(raw: unknown): Niche {
  return NICHES.find((n) => n === raw) ?? DEFAULT_NICHE;
}

export type NicheVocab = {
  /** Emoji que acompanha os textos. */
  emoji: string;
  /** "Bora escolher …" (o que o cliente escolhe hoje). */
  choice: string;
  /** Frase de cozinha pronta para atender. */
  ready: string;
  /** Substantivo curto do pedido ("o seu pedido", "a sua pizza"). */
  craving: string;
};

const VOCAB: Record<Niche, NicheVocab> = {
  HAMBURGUERIA: { emoji: "🍔", choice: "o lanche de hoje", ready: "A chapa já está quente", craving: "matar essa fome" },
  PIZZARIA: { emoji: "🍕", choice: "a pizza de hoje", ready: "O forno já está aceso", craving: "matar essa fome" },
  RESTAURANTE: { emoji: "🍽️", choice: "o prato de hoje", ready: "A cozinha já está a todo vapor", craving: "matar essa fome" },
  CAFETERIA: { emoji: "☕", choice: "o que vai pedir hoje", ready: "Já estamos prontos para atender", craving: "matar essa vontade" },
};

/** Nome da etapa "em preparo" do pedido (coluna do painel e linha do acompanhamento do cliente). Genérico, sem ser só café. */
export function preparingStage(niche: Niche | string | null | undefined): { title: string; empty: string } {
  switch (resolveNiche(niche)) {
    case "PIZZARIA":
      return { title: "No Forno", empty: "Nada no forno agora" };
    case "RESTAURANTE":
    case "CAFETERIA":
      return { title: "Em Preparo", empty: "Nada em preparo agora" };
    default:
      return { title: "Na Chapa", empty: "Nada na chapa agora" };
  }
}

export function nicheVocab(niche: Niche | string | null | undefined): NicheVocab {
  return VOCAB[resolveNiche(niche)];
}

/** Exemplos (placeholders) dos campos do topo da vitrine em Config → Loja, conforme o nicho. */
export function heroPlaceholders(niche: Niche | string | null | undefined): { badge: string; title: string; subtitle: string } {
  switch (resolveNiche(niche)) {
    case "PIZZARIA":
      return { badge: "Pizzaria • Forno a lenha • Entrega rápida", title: "Pizza quentinha, do forno à sua mesa", subtitle: "Massa de fermentação lenta, ingredientes frescos e muito queijo." };
    case "RESTAURANTE":
      return { badge: "Restaurante • Comida caseira • Marmitas", title: "Comida de verdade, feita no capricho", subtitle: "Pratos do dia, porções e marmitas preparados na hora." };
    case "CAFETERIA":
      return { badge: "Cafeteria • Empório • Produtos Naturais", title: "Sabor artesanal em cada pausa", subtitle: "Cafés especiais, salgados assados na hora…" };
    default:
      return { badge: "Hamburgueria • Artesanal • Delivery", title: "Hambúrguer artesanal, do jeito que você gosta", subtitle: "Blends suculentos, pão macio e acompanhamentos na chapa." };
  }
}

/** Como chamar o item quando o cliente não tem um favorito ("bateu saudade do seu burger?"). */
export function favoriteFallback(niche: Niche | string | null | undefined): string {
  switch (resolveNiche(niche)) {
    case "PIZZARIA":
      return "pizza";
    case "RESTAURANTE":
      return "prato";
    case "CAFETERIA":
      return "café";
    default:
      return "burger";
  }
}

/* ------------------------- Textos padrão por nicho ------------------------- */

/** Aviso de que abrimos (o texto que aparece como exemplo/placeholder no painel). */
export function defaultReopenText(niche: Niche | string | null | undefined): string {
  const v = nicheVocab(niche);
  return `Oi {nome}! Já abrimos aqui na {loja} 🔥 ${v.ready}. Bora escolher ${v.choice}?`;
}

/** Lembrete de carrinho abandonado, sem e com cupom. */
export function defaultCartText(niche: Niche | string | null | undefined): string {
  return `Oi {nome}! Seu pedido ficou esperando por aqui ${nicheVocab(niche).emoji} Quer finalizar? É só tocar no botão abaixo.`;
}

export function defaultCartCouponText(niche: Niche | string | null | undefined): string {
  return `Oi {nome}! Seu pedido ficou esperando por aqui ${nicheVocab(niche).emoji} Separei o cupom {cupom} com {desconto} de desconto pra você finalizar. É só tocar no botão abaixo.`;
}

/** Pedido de nota pós-entrega. */
export function defaultRatingText(niche: Niche | string | null | undefined): string {
  return `Oi {nome}! Seu pedido chegou direitinho? Conta pra gente: que nota você dá de 1 a 5? ${nicheVocab(niche).emoji}`;
}

/** Variações do aviso de abertura quando o dono não escreve texto próprio. */
export function reopenVariants(niche: Niche | string | null | undefined, input: { name: string; attendant: string; store: string }): string[] {
  const v = nicheVocab(niche);
  return [
    `Oi${input.name}! Aqui é a ${input.attendant} da ${input.store} 😄 Vi que você passou por aqui há pouco, mas seu pedido ainda não chegou pra gente. Bora ${v.craving}?`,
    `Oi${input.name}! Já abrimos aqui na ${input.store} ${v.emoji} Você tinha falado com a gente e ${v.ready.charAt(0).toLowerCase()}${v.ready.slice(1)}. Quer dar uma olhada no cardápio?`,
    `E aí${input.name}! Passando pra avisar que a ${input.store} já está aberta 😋 Bora escolher ${v.choice}?`,
  ];
}

/** Convite a quem puxou conversa e não pediu (3 variações). */
export function abandonedChatVariants(niche: Niche | string | null | undefined, name: string): string[] {
  const v = nicheVocab(niche);
  return [
    `Oi${name}! Ficou alguma dúvida? Se quiser, monta o pedido rapidinho pelo cardápio aqui embaixo ${v.emoji}`,
    `E aí${name}, ainda bateu fome? ${v.ready} e o cardápio está aqui pra você escolher 😋`,
    `Oi${name}! Passando pra ver se deu tudo certo. Quando quiser pedir, é só tocar no botão abaixo 😉`,
  ];
}
