import { and, desc, eq, gte, lt, notInArray, sql } from "drizzle-orm";

import { reconcileCashDrawer, type DrawerReconciliation } from "@/core/finance/cash-drawer";
import { db } from "@/infra/db";
import { cashDrawerShifts, chartOfAccounts, financialEntries, orders } from "@/infra/db/schema";

export type DrawerWithdrawal = { id: string; description: string; amountCents: number; accountCode: string; accountName: string };

export type DrawerView = {
  date: string;
  shift: { openingCents: number; countedCents: number | null; notes: string | null; closed: boolean } | null;
  cashSalesCents: number;
  withdrawals: DrawerWithdrawal[];
  withdrawalsCents: number;
  reconciliation: DrawerReconciliation | null;
};

/** Vendas em dinheiro do dia (pedidos não cancelados e já aceitos) + sangrias/compras de balcão + conferência. */
export async function loadDrawer(tenantId: string, date: string): Promise<DrawerView> {
  const from = new Date(`${date}T00:00:00-03:00`);
  const to = new Date(from.getTime() + 86_400_000);

  const [[shift], [sales], withdrawals] = await Promise.all([
    db
      .select()
      .from(cashDrawerShifts)
      .where(and(eq(cashDrawerShifts.tenantId, tenantId), eq(cashDrawerShifts.shiftDate, date)))
      .limit(1),
    db
      .select({ total: sql<number>`coalesce(sum(${orders.totalCents}), 0)`.mapWith(Number) })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, tenantId),
          eq(orders.paymentMethod, "CASH"),
          gte(orders.createdAt, from),
          lt(orders.createdAt, to),
          notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
        ),
      ),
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
  ]);

  const cashSalesCents = sales?.total ?? 0;
  const withdrawalsCents = withdrawals.reduce((sum, w) => sum + w.amountCents, 0);
  return {
    date,
    shift: shift
      ? { openingCents: shift.openingCents, countedCents: shift.countedCents, notes: shift.notes, closed: shift.closedAt !== null }
      : null,
    cashSalesCents,
    withdrawals,
    withdrawalsCents,
    reconciliation: shift
      ? reconcileCashDrawer({ openingCents: shift.openingCents, cashSalesCents, withdrawalsCents, countedCents: shift.countedCents })
      : null,
  };
}
