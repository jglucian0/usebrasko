/**
 * Desempenho e comissão dos garçons (regra pura).
 * Venda = pedido de salão não cancelado lançado pelo garçom (`orders.waiter_id`). Mesa atendida e tempo de mesa vêm das
 * contas FECHADAS em que ele era o responsável. A comissão é % sobre a venda e só conta o que ainda não foi acertado.
 */

export const WAITER_METRICS = ["revenue", "orders", "avgTicket", "tables", "avgTime", "perGuest", "serviceFee", "commission"] as const;
export type WaiterMetric = (typeof WAITER_METRICS)[number];

export const WAITER_METRIC_LABELS: Record<WaiterMetric, string> = {
  revenue: "Vendas",
  orders: "Pedidos",
  avgTicket: "Ticket médio por mesa",
  tables: "Mesas atendidas",
  avgTime: "Tempo médio de mesa",
  perGuest: "Gasto por pessoa",
  serviceFee: "Taxa de serviço",
  commission: "Comissão",
};

export type PerfOrder = {
  waiterId: string | null;
  totalCents: number;
  status: string;
  settled: boolean;
};

export type PerfSession = {
  waiterId: string | null;
  guests: number;
  openedAt: string;
  closedAt: string;
  subtotalCents: number;
  serviceFeeCents: number;
  feeSettled: boolean;
};

export type WaiterPerformance = {
  waiterId: string;
  revenueCents: number;
  orders: number;
  tables: number;
  /** Ticket médio por mesa fechada (subtotal / mesas). */
  avgTicketCents: number;
  avgTableMinutes: number;
  perGuestCents: number;
  serviceFeeCents: number;
  /** Comissão do período (todas as vendas). */
  commissionCents: number;
  /** O que ainda falta acertar: comissão das vendas e taxa de serviço das mesas ainda não acertadas. */
  pendingCommissionCents: number;
  pendingServiceFeeCents: number;
};

/** Comissão em centavos (arredonda ao centavo mais próximo; porcentagem inválida = 0). */
export function commissionFor(revenueCents: number, pct: number): number {
  if (!(revenueCents > 0) || !(pct > 0)) return 0;
  return Math.round((revenueCents * pct) / 100);
}

export function calculateWaiterPerformance(input: {
  waiterIds: string[];
  orders: PerfOrder[];
  sessions: PerfSession[];
  commissionPct: number;
}): WaiterPerformance[] {
  return input.waiterIds
    .map((waiterId) => {
      const mineOrders = input.orders.filter((o) => o.waiterId === waiterId && o.status !== "CANCELED");
      const mineSessions = input.sessions.filter((s) => s.waiterId === waiterId);
      const revenueCents = mineOrders.reduce((sum, o) => sum + o.totalCents, 0);
      const pendingRevenue = mineOrders.filter((o) => !o.settled).reduce((sum, o) => sum + o.totalCents, 0);
      const sessionsSubtotal = mineSessions.reduce((sum, s) => sum + s.subtotalCents, 0);
      const guests = mineSessions.reduce((sum, s) => sum + Math.max(1, s.guests), 0);
      const minutes = mineSessions.reduce((sum, s) => {
        const ms = new Date(s.closedAt).getTime() - new Date(s.openedAt).getTime();
        return sum + (Number.isFinite(ms) && ms > 0 ? ms / 60_000 : 0);
      }, 0);
      const tables = mineSessions.length;
      return {
        waiterId,
        revenueCents,
        orders: mineOrders.length,
        tables,
        avgTicketCents: tables ? Math.round(sessionsSubtotal / tables) : 0,
        avgTableMinutes: tables ? Math.round(minutes / tables) : 0,
        perGuestCents: guests ? Math.round(sessionsSubtotal / guests) : 0,
        serviceFeeCents: mineSessions.reduce((sum, s) => sum + s.serviceFeeCents, 0),
        commissionCents: commissionFor(revenueCents, input.commissionPct),
        pendingCommissionCents: commissionFor(pendingRevenue, input.commissionPct),
        pendingServiceFeeCents: mineSessions.filter((s) => !s.feeSettled).reduce((sum, s) => sum + s.serviceFeeCents, 0),
      };
    })
    .sort((a, b) => b.revenueCents - a.revenueCents);
}
