/** Totalizador de cada coluna do KDS (quantidade e soma em centavos). Puro; cancelados e entregues nunca entram. */

type SummarizableOrder = { status: string; totalCents: number };

export type ColumnSummary = { count: number; totalCents: number };

export function summarizeColumn(orders: readonly SummarizableOrder[], statuses: readonly string[]): ColumnSummary {
  let count = 0;
  let totalCents = 0;
  for (const order of orders) {
    if (!statuses.includes(order.status)) continue;
    count += 1;
    totalCents += order.totalCents;
  }
  return { count, totalCents };
}

/** Aba do celular: "Novos (3)". */
export function tabLabel(title: string, count: number): string {
  return `${title} (${count})`;
}

/** Minutos desde a criação, nunca negativo (relógio do servidor pode estar um pouco à frente). */
export function elapsedMinutes(createdAtIso: string, nowMs: number): number {
  const created = Date.parse(createdAtIso);
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((nowMs - created) / 60_000));
}

/** Pedido passou do tempo estimado da loja (alerta visual de atraso). */
export function isOverEta(createdAtIso: string, nowMs: number, etaMinutes: number): boolean {
  return elapsedMinutes(createdAtIso, nowMs) > etaMinutes;
}
