/** Avaliação pós-entrega (nota de 1 a 5 pelo WhatsApp). Regras puras; o envio e o banco ficam em infra/whatsapp/ratings. */

export const RATING_ID_PREFIX = "rate";

/** Linhas da lista que o cliente vê (id = `rate:{pedido}:{nota}`). */
export const RATING_OPTIONS = [
  { rating: 5, title: "⭐⭐⭐⭐⭐ Excelente", description: "Amei, tudo perfeito" },
  { rating: 4, title: "⭐⭐⭐⭐ Muito bom", description: "Gostei bastante" },
  { rating: 3, title: "⭐⭐⭐ Normal", description: "Dá pra melhorar" },
  { rating: 2, title: "⭐⭐ Ruim", description: "Teve problema" },
  { rating: 1, title: "⭐ Péssimo", description: "Não gostei nada" },
] as const;

export const ratingRowId = (orderId: string, rating: number) => `${RATING_ID_PREFIX}:${orderId}:${rating}`;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ID_RE = new RegExp(`^${RATING_ID_PREFIX}:(${UUID}):([1-5])$`, "i");

/** Resposta tocada na lista: `rate:{pedido}:{nota}`. */
export function parseRatingReplyId(replyId: string | undefined | null): { orderId: string; rating: number } | null {
  const m = replyId ? ID_RE.exec(replyId.trim()) : null;
  return m ? { orderId: m[1].toLowerCase(), rating: Number(m[2]) } : null;
}

/** Quando o WhatsApp mostrou só texto (sem lista): "5", "nota 4", "3 estrelas". null se não parece uma nota. */
export function parseRatingText(content: string): number | null {
  const m = /^\s*(?:nota\s*)?([1-5])\s*(?:\/\s*5)?\s*(?:estrelas?|⭐️?)?\s*[.!]?\s*$/i.exec(content);
  return m ? Number(m[1]) : null;
}

/** Textos das respostas à nota. */
export function ratingReplyKind(rating: number, googleMin: number): "GOOGLE" | "FEEDBACK" | "SORRY" {
  if (rating >= googleMin) return "GOOGLE";
  return rating <= 2 ? "SORRY" : "FEEDBACK";
}

/** `hasReviewLink`: a loja tem link de avaliação? Sem ele a nota alta recebe só o agradecimento. */
export function ratingThanksText(kind: ReturnType<typeof ratingReplyKind>, firstName: string | null, hasReviewLink = true): string {
  const name = firstName ? ` ${firstName}` : "";
  if (kind === "GOOGLE" && !hasReviewLink) return `Que bom saber disso${name}! 🥰 Muito obrigado pela nota.`;
  if (kind === "GOOGLE") {
    return `Que bom saber disso${name}! 🥰 Obrigado pela nota. Se puder, deixa sua avaliação no Google também? Leva só um minutinho e ajuda muito a gente 🙏`;
  }
  if (kind === "FEEDBACK") {
    return `Obrigado pela sinceridade${name}! 🙏 Me conta o que podemos melhorar? A gente lê tudo e leva a sério.`;
  }
  return `Poxa${name}, sinto muito que não foi uma boa experiência 😔 Me conta o que aconteceu? Já avisei o nosso time para falar com você e resolver.`;
}
