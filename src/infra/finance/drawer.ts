import { and, desc, eq, gte, isNotNull, isNull, lt, notInArray, sql } from "drizzle-orm";

import { reconcileCashDrawer, type DrawerReconciliation } from "@/core/finance/cash-drawer";
import { registerWindow, summarizeRegister, type RegisterMethod, type RegisterSummary } from "@/core/finance/cash-register";
import { db } from "@/infra/db";
import { cashDrawerShifts, cashDrawerSupplies, chartOfAccounts, financialEntries, orders } from "@/infra/db/schema";

export type DrawerWithdrawal = { id: string; description: string; amountCents: number; accountCode: string; accountName: string };
export type DrawerSupply = { id: string; reason: string; amountCents: number; createdAt: string };

export type DrawerView = {
  date: string;
  shift: {
    id: string;
    openingCents: number;
    countedCents: number | null;
    notes: string | null;
    closed: boolean;
    /** ISO. O momento da abertura é o `created_at` do turno. */
    openedAt: string;
    closedAt: string | null;
    openedByName: string | null;
    closedByName: string | null;
  } | null;
  cashSalesCents: number;
  withdrawals: DrawerWithdrawal[];
  withdrawalsCents: number;
  supplies: DrawerSupply[];
  suppliesCents: number;
  summary: RegisterSummary;
  reconciliation: DrawerReconciliation | null;
};

/** Vendas do turno (pedidos não cancelados e já aceitos) por meio de pagamento + sangrias/suprimentos + conferência. */
export async function loadDrawer(tenantId: string, date: string, now: Date = new Date()): Promise<DrawerView> {
  const [shift] = await db
    .select()
    .from(cashDrawerShifts)
    .where(and(eq(cashDrawerShifts.tenantId, tenantId), eq(cashDrawerShifts.shiftDate, date)))
    .limit(1);
  const { from, to } = registerWindow(date, shift?.closedAt ?? null, now);

  const [salesRows, withdrawals, supplies] = await Promise.all([
    db
      .select({
        method: orders.paymentMethod,
        count: sql<number>`count(*)`.mapWith(Number),
        total: sql<number>`coalesce(sum(${orders.totalCents}), 0)`.mapWith(Number),
      })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, tenantId),
          gte(orders.createdAt, from),
          lt(orders.createdAt, to),
          notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
        ),
      )
      .groupBy(orders.paymentMethod),
    db
      .select({
        id: financialEntries.id,
        description: financialEntries.description,
        amountCents: financialEntries.amountCents,
        accountCode: chartOfAccounts.code,
        accountName: chartOfAccounts.name,
      })
      .from(financialEntries)
      .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
      .where(
        and(
          eq(financialEntries.tenantId, tenantId),
          eq(financialEntries.sourceType, "CASH_DRAWER"),
          eq(financialEntries.competenceDate, date),
          notInArray(financialEntries.status, ["CANCELLED"]),
        ),
      )
      .orderBy(desc(financialEntries.createdAt)),
    shift
      ? db
          .select({
            id: cashDrawerSupplies.id,
            reason: cashDrawerSupplies.reason,
            amountCents: cashDrawerSupplies.amountCents,
            createdAt: cashDrawerSupplies.createdAt,
          })
          .from(cashDrawerSupplies)
          .where(and(eq(cashDrawerSupplies.tenantId, tenantId), eq(cashDrawerSupplies.shiftId, shift.id)))
          .orderBy(desc(cashDrawerSupplies.createdAt))
      : Promise.resolve([]),
  ]);

  const withdrawalsCents = withdrawals.reduce((sum, w) => sum + w.amountCents, 0);
  const suppliesCents = supplies.reduce((sum, s) => sum + s.amountCents, 0);
  const summary = summarizeRegister({
    openingCents: shift?.openingCents ?? 0,
    suppliesCents,
    withdrawalsCents,
    sales: salesRows.map((r) => ({ method: r.method as RegisterMethod, count: r.count, totalCents: r.total })),
  });

  return {
    date,
    shift: shift
      ? {
          id: shift.id,
          openingCents: shift.openingCents,
          countedCents: shift.countedCents,
          notes: shift.notes,
          closed: shift.closedAt !== null,
          openedAt: shift.createdAt.toISOString(),
          closedAt: shift.closedAt?.toISOString() ?? null,
          openedByName: shift.openedByName,
          closedByName: shift.closedByName,
        }
      : null,
    cashSalesCents: summary.cashSalesCents,
    withdrawals,
    withdrawalsCents,
    supplies: supplies.map((s) => ({ id: s.id, reason: s.reason, amountCents: s.amountCents, createdAt: s.createdAt.toISOString() })),
    suppliesCents,
    summary,
    reconciliation: shift
      ? reconcileCashDrawer({
          openingCents: shift.openingCents,
          cashSalesCents: summary.cashSalesCents,
          suppliesCents,
          withdrawalsCents,
          countedCents: shift.countedCents,
        })
      : null,
  };
}

/** Dia do turno ainda aberto (o mais recente), para o caixa que atravessa a meia-noite. Nulo = nenhum aberto. */
export async function findOpenShiftDate(tenantId: string): Promise<string | null> {
  const [row] = await db
    .select({ shiftDate: cashDrawerShifts.shiftDate })
    .from(cashDrawerShifts)
    .where(and(eq(cashDrawerShifts.tenantId, tenantId), isNull(cashDrawerShifts.closedAt)))
    .orderBy(desc(cashDrawerShifts.shiftDate))
    .limit(1);
  return row?.shiftDate ?? null;
}

export type ShiftHistoryRow = {
  id: string;
  shiftDate: string;
  openedAt: string;
  closedAt: string;
  openedByName: string | null;
  closedByName: string | null;
  openingCents: number;
  countedCents: number | null;
};

/** Últimos turnos fechados (histórico rápido do modal). */
export async function loadShiftHistory(tenantId: string, limit = 10): Promise<ShiftHistoryRow[]> {
  const rows = await db
    .select()
    .from(cashDrawerShifts)
    .where(and(eq(cashDrawerShifts.tenantId, tenantId), isNotNull(cashDrawerShifts.closedAt)))
    .orderBy(desc(cashDrawerShifts.closedAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    shiftDate: r.shiftDate,
    openedAt: r.createdAt.toISOString(),
    closedAt: (r.closedAt as Date).toISOString(),
    openedByName: r.openedByName,
    closedByName: r.closedByName,
    openingCents: r.openingCents,
    countedCents: r.countedCents,
  }));
}
