/** Regras puras da sessão do WhatsApp (sem banco): estado do pedido, histórico isolado e saudação. */

/** Quantas mensagens do ciclo atual vão ao Gemini. */
export const HISTORY_LIMIT = 10;
/** Silêncio maior que isto encerra o ciclo: o próximo contato é um atendimento novo (o cadastro do cliente fica). */
export const SESSION_IDLE_RESET_MS = 2 * 60 * 60 * 1000;
/** Pedido entregue há mais que isto: o que se falou antes da entrega não vale mais como contexto. */
export const DELIVERED_NEW_CYCLE_AFTER_MS = 30 * 60 * 1000;

export type SessionProgress = {
  draftCart: unknown[] | null | undefined;
  addressConfirmed: boolean;
  paymentMethod: string | null | undefined;
};

export type NextStep = "CART" | "DELIVERY" | "PAYMENT" | "CHECKOUT";

export function nextStep(s: SessionProgress): NextStep {
  if (!s.draftCart || s.draftCart.length === 0) return "CART";
  if (!s.addressConfirmed) return "DELIVERY";
  // A forma de pagamento é escolhida na página de pagamento (não no chat): itens + entrega/retirada => fecha.
  return "CHECKOUT";
}

/** Carrinho + entrega/retirada resolvida + pagamento: o backend fecha o pedido sozinho. */
export const isCheckoutReady = (s: SessionProgress): boolean => nextStep(s) === "CHECKOUT";

type HistoryRow = { createdAt: Date | string | number };

/**
 * Isola o contexto do Gemini ao pedido atual: só mensagens a partir de `sessionStartedAt`,
 * as últimas `limit`, em ordem cronológica (pedidos antigos nunca contaminam o novo).
 */
export function selectSessionMessages<T extends HistoryRow>(
  rows: T[],
  sessionStartedAt: Date | null | undefined,
  limit: number = HISTORY_LIMIT,
): T[] {
  const from = sessionStartedAt ? sessionStartedAt.getTime() : -Infinity;
  return rows
    .filter((r) => new Date(r.createdAt).getTime() >= from)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .slice(-limit);
}

export type CycleInput = {
  /** Início do pedido/atendimento gravado na sessão. */
  sessionStartedAt: Date | null | undefined;
  /** Quando o último pedido do cliente foi entregue (nulo = não há). */
  lastDeliveredAt?: Date | null;
  now: Date;
};

/** Instante a partir do qual as mensagens fazem parte do atendimento atual. */
export function cycleStartAt({ sessionStartedAt, lastDeliveredAt, now }: CycleInput): Date {
  const delivered =
    lastDeliveredAt && now.getTime() - lastDeliveredAt.getTime() >= DELIVERED_NEW_CYCLE_AFTER_MS ? lastDeliveredAt.getTime() : 0;
  return new Date(Math.max(sessionStartedAt?.getTime() ?? 0, delivered, now.getTime() - SESSION_IDLE_RESET_MS));
}

/** Mensagens do ciclo atual (sem marcas internas do sistema), em ordem cronológica e no máximo `HISTORY_LIMIT`. */
export function selectCycleMessages<T extends HistoryRow & { role: string }>(rows: T[], input: CycleInput): T[] {
  return selectSessionMessages(
    rows.filter((r) => r.role !== "system"),
    cycleStartAt(input),
  );
}

const CLOSING_WORDS = new Set([
  "ja", "chegou", "chegaram", "valeu", "vlw", "obrigado", "obrigada", "brigado", "brigada", "muito", "show", "top", "perfeito", "demais", "tmj",
]);

/** "Já chegou", "Valeu", "Obrigado"…: o cliente encerrou o papo (mensagem curta só com palavras de despedida). */
export function isClosingMessage(text: string): boolean {
  const words = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  return words.length > 0 && words.length <= 5 && words.every((w) => CLOSING_WORDS.has(w));
}
