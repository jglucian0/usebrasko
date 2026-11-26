import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";

import { calculateWaiterPerformance, commissionFor, type PerfOrder, type PerfSession, type WaiterPerformance } from "@/core/tables/waiter-performance";
import { db } from "@/infra/db";
import { orders, tableSessions, waiters } from "@/infra/db/schema";
import { recordServiceFeePayout, recordWaiterPayout } from "@/infra/finance/ledger";
import { loadDineInSettings } from "@/infra/tables/tables";

export type WaiterPerformanceRow = WaiterPerformance & { name: string; isActive: boolean };

export type WaiterPerformanceReport = {
  fromIso: string;
  toIso: string;
  commissionPct: number;
  rows: WaiterPerformanceRow[];
  /** Vendas de salão do período sem garçom (QR e painel), para o dono ver o quanto ninguém "vendeu". */
  unassignedRevenueCents: number;
};

/**
 * Desempenho por garçom no período [from, to). Venda = pedidos de salão do garçom (sem cancelados); mesas e tempo vêm
 * das contas fechadas dele. `settled` = já acertado OU conta ainda aberta (só se acerta o que está fechado).
 */
export async function loadWaiterPerformance(tenantId: string, from: Date, to: Date): Promise<WaiterPerformanceReport> {
  const [settings, waiterRows, orderRows, sessionRows] = await Promise.all([
    loadDineInSettings(tenantId),
    db.select({ id: waiters.id, name: waiters.name, isActive: waiters.isActive }).from(waiters).where(eq(waiters.tenantId, tenantId)).orderBy(asc(waiters.name)),
    db
      .select({
        // O crédito da venda é do garçom INICIAL da conta (quem abriu/assumiu), não de quem lançou o pedido.
        waiterId: tableSessions.waiterId,
        totalCents: orders.totalCents,
        status: orders.status,
        settledAt: orders.waiterSettledAt,
        sessionStatus: tableSessions.status,
      })
      .from(orders)
      .leftJoin(tableSessions, eq(tableSessions.id, orders.tableSessionId))
      .where(and(eq(orders.tenantId, tenantId), eq(orders.deliveryType, "DINE_IN"), gte(orders.createdAt, from), lt(orders.createdAt, to))),
    db
      .select({
        waiterId: tableSessions.waiterId,
        guests: tableSessions.guests,
        openedAt: tableSessions.openedAt,
        closedAt: tableSessions.closedAt,
        subtotalCents: tableSessions.subtotalCents,
        serviceFeeCents: tableSessions.serviceFeeCents,
        feeSettledAt: tableSessions.waiterFeeSettledAt,
      })
      .from(tableSessions)
      .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "CLOSED"), isNotNull(tableSessions.closedAt), gte(tableSessions.closedAt, from), lt(tableSessions.closedAt, to))),
  ]);

  const perfOrders: PerfOrder[] = orderRows.map((o) => ({
    waiterId: o.waiterId,
    totalCents: o.totalCents,
    status: o.status,
    settled: o.settledAt !== null || o.sessionStatus !== "CLOSED",
  }));
  const perfSessions: PerfSession[] = sessionRows.map((s) => ({
    waiterId: s.waiterId,
    guests: s.guests,
    openedAt: s.openedAt.toISOString(),
    closedAt: (s.closedAt as Date).toISOString(),
    subtotalCents: s.subtotalCents ?? 0,
    serviceFeeCents: s.serviceFeeCents ?? 0,
    feeSettled: s.feeSettledAt !== null,
  }));

  const perf = calculateWaiterPerformance({
    waiterIds: waiterRows.map((w) => w.id),
    orders: perfOrders,
    sessions: perfSessions,
    commissionPct: settings.waiterCommissionPct,
  });
  const meta = new Map(waiterRows.map((w) => [w.id, w]));
  const rows = perf
    .map((p) => ({ ...p, name: meta.get(p.waiterId)?.name ?? "—", isActive: meta.get(p.waiterId)?.isActive ?? false }))
    // Garçom desativado sem movimento no período não polui o ranking.
    .filter((r) => r.isActive || r.revenueCents > 0 || r.tables > 0);

  return {
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    commissionPct: settings.waiterCommissionPct,
    rows,
    unassignedRevenueCents: perfOrders.filter((o) => !o.waiterId && o.status !== "CANCELED").reduce((sum, o) => sum + o.totalCents, 0),
  };
}

/**
 * Acerta o garçom: marca como acertadas as comissões dos pedidos (de contas FECHADAS) e a taxa de serviço das contas
 * fechadas até `to`. Só o que está dentro do período mostrado e ainda não acertado; repetir não duplica.
 */
export async function settleWaiter(
  tenantId: string,
  waiterId: string,
  from: Date,
  to: Date,
): Promise<{ orders: number; sessions: number; commissionCents: number }> {
  // Contas fechadas em que ELE é o garçom inicial: todos os pedidos delas (de qualquer garçom) contam para ele.
  const closedSessions = db
    .select({ id: tableSessions.id })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "CLOSED"), eq(tableSessions.waiterId, waiterId)));
  const now = new Date();
  const settledOrders = await db
    .update(orders)
    .set({ waiterSettledAt: now })
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(orders.deliveryType, "DINE_IN"),
        isNull(orders.waiterSettledAt),
        sql`${orders.status} <> 'CANCELED'`,
        gte(orders.createdAt, from),
        lte(orders.createdAt, to),
        inArray(orders.tableSessionId, closedSessions),
      ),
    )
    .returning({ id: orders.id, totalCents: orders.totalCents });
  const settledSessions = await db
    .update(tableSessions)
    .set({ waiterFeeSettledAt: now })
    .where(
      and(
        eq(tableSessions.tenantId, tenantId),
        eq(tableSessions.waiterId, waiterId),
        eq(tableSessions.status, "CLOSED"),
        isNull(tableSessions.waiterFeeSettledAt),
        gte(tableSessions.closedAt, from),
        lte(tableSessions.closedAt, to),
      ),
    )
    .returning({ id: tableSessions.id, feeCents: tableSessions.serviceFeeCents });
  // Comissão paga agora = % sobre as vendas que acabaram de ser acertadas; vira custo (4.04) na DRE.
  const [settings, [waiter]] = await Promise.all([
    loadDineInSettings(tenantId),
    db.select({ name: waiters.name }).from(waiters).where(and(eq(waiters.id, waiterId), eq(waiters.tenantId, tenantId))).limit(1),
  ]);
  const commissionCents = commissionFor(
    settledOrders.reduce((sum, o) => sum + o.totalCents, 0),
    settings.waiterCommissionPct,
  );
  await recordWaiterPayout(tenantId, { waiterId, waiterName: waiter?.name ?? "Garçom", commissionCents, settledAt: now });
  // A taxa de serviço repassada sai da conta transitória (7.02): zera o que entrou em 7.01 na conta dessas mesas.
  await recordServiceFeePayout(tenantId, {
    waiterId,
    waiterName: waiter?.name ?? "Garçom",
    amountCents: settledSessions.reduce((sum, x) => sum + (x.feeCents ?? 0), 0),
    settledAt: now,
  });
  return { orders: settledOrders.length, sessions: settledSessions.length, commissionCents };
}
