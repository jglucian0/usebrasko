/** Resumo do turno de caixa (modal "Caixa" da tela de Pedidos). Regra pura, sem banco. */

import { reconcileCashDrawer } from "./cash-drawer";

/** Meios de pagamento do pedido (`payment_method`); o salão fecha a conta em um destes. */
export const REGISTER_METHODS = ["CASH", "PIX", "CREDIT_CARD", "CARD_ON_DELIVERY"] as const;
export type RegisterMethod = (typeof REGISTER_METHODS)[number];

export const REGISTER_METHOD_LABEL: Record<RegisterMethod, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  CREDIT_CARD: "Cartão online",
  CARD_ON_DELIVERY: "Cartão (maquininha)",
};

export type SalesRow = { method: RegisterMethod; count: number; totalCents: number };

export type RegisterSummary = {
  lines: { method: RegisterMethod; label: string; count: number; totalCents: number }[];
  ordersCount: number;
  /** Valor total dos pedidos do turno (todos os meios). */
  ordersTotalCents: number;
  /** Vendas + suprimentos. */
  inflowCents: number;
  outflowCents: number;
  /** Saldo inicial + entradas - saídas. */
  finalBalanceCents: number;
  cashSalesCents: number;
  /** Somente dinheiro na gaveta: saldo inicial + vendas em dinheiro + suprimentos - saídas. */
  cashInDrawerCents: number;
};

export function summarizeRegister(input: {
  openingCents: number;
  suppliesCents: number;
  withdrawalsCents: number;
  sales: readonly SalesRow[];
}): RegisterSummary {
  const lines = REGISTER_METHODS.map((method) => {
    const rows = input.sales.filter((s) => s.method === method);
    return {
      method,
      label: REGISTER_METHOD_LABEL[method],
      count: rows.reduce((sum, r) => sum + r.count, 0),
      totalCents: rows.reduce((sum, r) => sum + r.totalCents, 0),
    };
  });
  const ordersTotalCents = lines.reduce((sum, l) => sum + l.totalCents, 0);
  const ordersCount = lines.reduce((sum, l) => sum + l.count, 0);
  const cashSalesCents = lines.find((l) => l.method === "CASH")?.totalCents ?? 0;
  const inflowCents = ordersTotalCents + input.suppliesCents;
  return {
    lines,
    ordersCount,
    ordersTotalCents,
    inflowCents,
    outflowCents: input.withdrawalsCents,
    finalBalanceCents: input.openingCents + inflowCents - input.withdrawalsCents,
    cashSalesCents,
    cashInDrawerCents: reconcileCashDrawer({
      openingCents: input.openingCents,
      cashSalesCents,
      suppliesCents: input.suppliesCents,
      withdrawalsCents: input.withdrawalsCents,
      countedCents: null,
    }).expectedCents,
  };
}

/**
 * Janela das vendas do turno: do começo do dia do turno até o fechamento (ou até agora, se aberto).
 * Turno aberto passando da meia-noite continua contando as vendas da madrugada.
 */
export function registerWindow(shiftDate: string, closedAt: Date | null, now: Date): { from: Date; to: Date } {
  const from = new Date(`${shiftDate}T00:00:00-03:00`);
  const dayEnd = new Date(from.getTime() + 86_400_000);
  if (closedAt) return { from, to: new Date(Math.max(closedAt.getTime(), dayEnd.getTime())) };
  return { from, to: new Date(Math.max(now.getTime(), dayEnd.getTime())) };
}

/** 8_100_000 -> "2h 15min"; 45 min -> "45min". */
export function formatShiftDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}min` : `${minutes}min`;
}
