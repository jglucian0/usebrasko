import { and, asc, desc, eq, gte, inArray, isNotNull, like, lt, ne, or, sql } from "drizzle-orm";

import {
  DEFAULT_CHART_OF_ACCOUNTS,
  SYSTEM_CODES,
  type EntrySourceType,
  type EntryStatus,
} from "@/core/finance/chart-of-accounts";
import {
  buildCourierPayoutEntry,
  buildOrderEntries,
  buildServiceFeeEntries,
  buildServiceFeePayoutEntry,
  buildWaiterPayoutEntry,
  entryKey,
  planOrderSync,
  resolveFinanceSettings,
  storeDate,
  type ExistingEntry,
  type FinanceSettings,
  type LedgerOrder,
  type PlannedEntry,
} from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import {
  chartOfAccounts,
  financeSettings,
  financialEntries,
  diningTables,
  orderItems,
  orders,
  payments,
  tableSessions,
} from "@/infra/db/schema";

import { lastDayOfMonth as lastDay } from "@/core/finance/closing";
import { planTaxProvisions } from "@/infra/tax/tax-settings";

import { deleteReportCache, dreCacheKey } from "./report-cache";

export type Account = typeof chartOfAccounts.$inferSelect;

/* ------------------------------------------------------------------ */
/* Plano de contas e configuração                                      */
/* ------------------------------------------------------------------ */

/** Cria o plano padrão do tenant. Idempotente: contas existentes (por código) nunca são tocadas. */
export async function seedDefaultChartOfAccounts(tenantId: string): Promise<void> {
  await db
    .insert(chartOfAccounts)
    .values(DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a, tenantId, isSystem: true })))
    .onConflictDoNothing({ target: [chartOfAccounts.tenantId, chartOfAccounts.code] });
}

/** Contas do tenant; semeia o plano padrão na primeira vez. */
export async function loadAccounts(tenantId: string): Promise<Account[]> {
  const select = () =>
    db.select().from(chartOfAccounts).where(eq(chartOfAccounts.tenantId, tenantId)).orderBy(asc(chartOfAccounts.code));
  let rows = await select();
  if (rows.length === 0) {
    await seedDefaultChartOfAccounts(tenantId);
    rows = await select();
  }
  return rows.sort((a, b) => a.code.localeCompare(b.code, "pt-BR", { numeric: true }));
}

export async function loadFinanceSettings(tenantId: string): Promise<FinanceSettings> {
  const [row] = await db
    .select({ settings: financeSettings.settings })
    .from(financeSettings)
    .where(eq(financeSettings.tenantId, tenantId))
    .limit(1);
  return resolveFinanceSettings(row?.settings);
}

/* ------------------------------------------------------------------ */
/* Gravação idempotente                                                */
/* ------------------------------------------------------------------ */

const monthOf = (iso: string) => iso.slice(0, 7);

/** Meses de DRE afetados por um lançamento (competência e caixa). */
export function monthsAffected(entry: { competenceDate: string; settlementDate: string | null }): string[] {
  return [...new Set([monthOf(entry.competenceDate), ...(entry.settlementDate ? [monthOf(entry.settlementDate)] : [])])];
}

/** Invalida o cache R2 dos meses informados (sem mutação não regenera: o cache só cai quando o razão muda). */
export async function invalidateDreCache(tenantId: string, months: Iterable<string>): Promise<void> {
  const unique = [...new Set(months)];
  if (unique.length > 0) await deleteReportCache(unique.map((m) => dreCacheKey(tenantId, m)));
}

/**
 * Grava lançamentos planejados; o índice único `(tenant, sourceType, sourceId)` descarta repetição, mesmo
 * com duas requisições simultâneas. Devolve quantos entraram de fato.
 */
export async function insertPlannedEntries(tenantId: string, planned: readonly PlannedEntry[], accounts: readonly Account[]): Promise<number> {
  if (planned.length === 0) return 0;
  const byCode = new Map(accounts.map((a) => [a.code, a.id]));
  const values = planned.flatMap((p) => {
    const accountId = byCode.get(p.accountCode);
    // Conta do sistema removida/ausente: não lança (melhor que lançar na conta errada).
    if (!accountId) return [];
    return [
      {
        tenantId,
        accountId,
        description: p.description,
        amountCents: p.amountCents,
        competenceDate: p.competenceDate,
        settlementDate: p.settlementDate,
        status: p.status,
        paymentMethod: p.paymentMethod,
        sourceType: p.sourceType,
        sourceId: p.sourceId,
      },
    ];
  });
  if (values.length === 0) return 0;
  const inserted = await db
    .insert(financialEntries)
    .values(values)
    .onConflictDoNothing({ target: [financialEntries.tenantId, financialEntries.sourceType, financialEntries.sourceId] })
    .returning({ competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate });
  await invalidateDreCache(tenantId, inserted.flatMap(monthsAffected));
  return inserted.length;
}

/** Anula a provisão de imposto de um pedido totalmente devolvido. */
async function voidEntry(tenantId: string, sourceType: "ORDER", sourceId: string): Promise<void> {
  const voided = await db
    .update(financialEntries)
    .set({ status: "CANCELLED" })
    .where(
      and(
        eq(financialEntries.tenantId, tenantId),
        eq(financialEntries.sourceType, sourceType),
        eq(financialEntries.sourceId, sourceId),
        ne(financialEntries.status, "CANCELLED"),
      ),
    )
    .returning({ competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate });
  await invalidateDreCache(tenantId, voided.flatMap(monthsAffected));
}

/* ------------------------------------------------------------------ */
/* Pedidos -> razão                                                    */
/* ------------------------------------------------------------------ */

type OrderRow = Omit<LedgerOrder, "paidAt"> & { tenantId: string; updatedAt: Date };

const orderColumns = {
  id: orders.id,
  tenantId: orders.tenantId,
  orderNumber: orders.orderNumber,
  status: orders.status,
  deliveryType: orders.deliveryType,
  paymentMethod: orders.paymentMethod,
  subtotalCents: orders.subtotalCents,
  deliveryFeeCents: orders.deliveryFeeCents,
  discountCents: orders.discountCents,
  totalCents: orders.totalCents,
  createdAt: orders.createdAt,
  updatedAt: orders.updatedAt,
};

async function paidAtByOrder(orderIds: string[]): Promise<Map<string, Date>> {
  if (orderIds.length === 0) return new Map();
  const rows = await db
    .select({ orderId: payments.orderId, paidAt: payments.paidAt })
    .from(payments)
    .where(and(inArray(payments.orderId, orderIds), inArray(payments.status, ["CONFIRMED", "RECEIVED"])));
  const map = new Map<string, Date>();
  for (const r of rows) {
    if (!r.paidAt) continue;
    const current = map.get(r.orderId);
    if (!current || r.paidAt < current) map.set(r.orderId, r.paidAt);
  }
  return map;
}

/** Taxas reais já informadas pelo gateway (webhook), por pedido: o razão nasce com elas em vez da estimativa. */
async function realFeeByOrder(orderIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (orderIds.length === 0) return map;
  const rows = await db
    .select({ orderId: payments.orderId, fee: payments.providerFeeCents })
    .from(payments)
    .where(and(inArray(payments.orderId, orderIds), isNotNull(payments.providerFeeCents), inArray(payments.status, ["CONFIRMED", "RECEIVED"])));
  for (const r of rows) if (r.fee !== null) map.set(r.orderId, r.fee);
  return map;
}

async function existingFor(tenantId: string, orderIds: string[]): Promise<Map<string, ExistingEntry[]>> {
  const map = new Map<string, ExistingEntry[]>();
  if (orderIds.length === 0) return map;
  const rows = await db
    .select({ sourceType: financialEntries.sourceType, sourceId: financialEntries.sourceId, amountCents: financialEntries.amountCents })
    .from(financialEntries)
    .where(
      and(
        eq(financialEntries.tenantId, tenantId),
        inArray(financialEntries.sourceType, ["ORDER", "PAYMENT_FEE", "ORDER_REFUND"]),
        inArray(sql`split_part(${financialEntries.sourceId}, ':', 1)`, orderIds),
      ),
    );
  for (const r of rows) {
    const orderId = r.sourceId.split(":")[0];
    map.set(orderId, [...(map.get(orderId) ?? []), r]);
  }
  return map;
}

/** Lança o que falta dos pedidos informados (mesmo tenant). Devolve quantos lançamentos novos entraram. */
async function syncOrders(tenantId: string, rows: OrderRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const [accounts, settings, paid, existing, realFees] = await Promise.all([
    loadAccounts(tenantId),
    loadFinanceSettings(tenantId),
    paidAtByOrder(rows.map((r) => r.id)),
    existingFor(tenantId, rows.map((r) => r.id)),
    realFeeByOrder(rows.map((r) => r.id)),
  ]);
  const today = storeDate(new Date());
  const taxProvisions = await planTaxProvisions(
    tenantId,
    rows.filter((r) => r.status !== "CANCELED"),
  );

  const planned: PlannedEntry[] = [];
  const voids: string[] = [];
  for (const row of rows) {
    const plan = planOrderSync({
      order: { ...row, paidAt: paid.get(row.id) ?? null, taxProvisionCents: taxProvisions.get(row.id), paymentFeeCents: realFees.get(row.id) },
      settings,
      today,
      canceledOn: storeDate(row.updatedAt),
      existing: existing.get(row.id) ?? [],
    });
    planned.push(...plan.entries);
    if (row.status === "CANCELED") voids.push(`${row.id}:${SYSTEM_CODES.SALES_TAX}`);
  }

  const inserted = await insertPlannedEntries(tenantId, planned, accounts);
  // Cancelado por inteiro: a provisão de imposto não vale mais (update idempotente).
  await Promise.all(voids.map((id) => voidEntry(tenantId, "ORDER", id)));
  return inserted;
}

/**
 * Hook de pedido: chamado após pagamento confirmado, avanço de status e cancelamento. Nunca lança erro
 * (roda em `after()`, sem bloquear o usuário) e é idempotente. O DRE ainda reconcilia o mês ao abrir.
 */
export async function syncOrderLedger(orderId: string): Promise<void> {
  try {
    const [row] = await db.select(orderColumns).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!row) return;
    await syncOrders(row.tenantId, [row]);
  } catch (error) {
    console.error("[finance] falha ao lançar pedido no razão:", error instanceof Error ? error.message : "erro");
  }
}

/**
 * O pedido mudou depois de entrar no razão (item cancelado ou transferido): alinha os valores dos lançamentos que ele já
 * tem com o que ele vale agora (receita, taxa estimada e provisão de imposto). Pedido ainda sem lançamento não precisa:
 * a primeira sincronização já lê os valores atuais. Lançamento que deixou de existir (valor zero) é cancelado.
 * Quem chama confere antes se o período está aberto. Nunca lança erro.
 */
export async function rematerializeOrderLedger(orderId: string): Promise<void> {
  try {
    const [row] = await db.select(orderColumns).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!row) return;
    const tenantId = row.tenantId;
    // Pedido cancelado por inteiro segue o fluxo normal de estorno. Só o que foi cancelado por ficar SEM itens (todos os
    // itens retirados) não teve venda: os lançamentos dele deixam de valer.
    const emptied = row.status === "CANCELED" && (await db.select({ id: orderItems.id }).from(orderItems).where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, orderId))).limit(1)).length === 0;
    if (row.status === "CANCELED" && !emptied) return;

    const existing = await db
      .select({ id: financialEntries.id, sourceType: financialEntries.sourceType, sourceId: financialEntries.sourceId, amountCents: financialEntries.amountCents, competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.tenantId, tenantId),
          inArray(financialEntries.sourceType, ["ORDER", "PAYMENT_FEE"]),
          ne(financialEntries.status, "CANCELLED"),
          sql`split_part(${financialEntries.sourceId}, ':', 1) = ${orderId}`,
        ),
      );
    if (existing.length === 0) return;

    const [settings, paid, realFees, taxProvisions] = await Promise.all([
      loadFinanceSettings(tenantId),
      paidAtByOrder([orderId]),
      realFeeByOrder([orderId]),
      planTaxProvisions(tenantId, [row]),
    ]);
    const planned = emptied
      ? []
      : buildOrderEntries(
      { ...row, paidAt: paid.get(orderId) ?? null, taxProvisionCents: taxProvisions.get(orderId), paymentFeeCents: realFees.get(orderId) },
      settings,
      storeDate(new Date()),
    );
    const byKey = new Map(planned.map((p) => [entryKey(p), p]));

    const months = new Set<string>();
    for (const e of existing) {
      const want = byKey.get(entryKey(e as { sourceType: EntrySourceType; sourceId: string }));
      if (want && want.amountCents === e.amountCents) continue;
      await db
        .update(financialEntries)
        .set(want ? { amountCents: want.amountCents, description: want.description } : { status: "CANCELLED" as EntryStatus })
        .where(eq(financialEntries.id, e.id));
      for (const m of monthsAffected(e)) months.add(m);
    }
    await invalidateDreCache(tenantId, [...months]);
  } catch (error) {
    console.error("[finance] falha ao ajustar o razão do pedido editado:", error instanceof Error ? error.message : "erro");
  }
}

/** Primeiro instante do mês em Brasília e do mês seguinte. */
export function monthRange(month: string): { from: Date; to: Date } {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: new Date(`${month}-01T00:00:00-03:00`), to: new Date(`${next}-01T00:00:00-03:00`) };
}

/**
 * Reconciliação do mês: lança pedidos que escaparam dos hooks (pagamento na entrega, histórico anterior à
 * funcionalidade) e promove a SETTLED o que já chegou à data de caixa. Barato e idempotente.
 */
export async function reconcileMonth(tenantId: string, month: string): Promise<number> {
  const { from, to } = monthRange(month);
  const rows = await db
    .select(orderColumns)
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), gte(orders.createdAt, from), lt(orders.createdAt, to), ne(orders.status, "AWAITING_PAYMENT")));

  // Só os pedidos que ainda não têm receita no razão (ou cancelados com receita sem estorno) mudam algo.
  const existing = await existingFor(tenantId, rows.map((r) => r.id));
  const pending = rows.filter((r) => {
    const mine = existing.get(r.id) ?? [];
    const hasRevenue = mine.some((e) => e.sourceType === "ORDER");
    if (r.status === "CANCELED") return hasRevenue && !mine.some((e) => e.sourceType === "ORDER_REFUND" && e.sourceId.endsWith(":full"));
    return !hasRevenue;
  });
  // Mês já fechado não recebe lançamento novo de pedido na reconciliação (o relatório fechado não muda sozinho).
  const [lock] = await db.select({ closedUntil: financeSettings.accountingClosedUntil }).from(financeSettings).where(eq(financeSettings.tenantId, tenantId)).limit(1);
  const monthLocked = !!lock?.closedUntil && lastDay(month) <= lock.closedUntil;
  const inserted = monthLocked ? 0 : await syncOrders(tenantId, pending);
  // Taxa de serviço (conta transitória) de contas de mesa fechadas no mês que escaparam do gancho do fechamento.
  if (!monthLocked) {
    const closed = await db
      .select({ id: tableSessions.id })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, tenantId),
          eq(tableSessions.status, "CLOSED"),
          eq(tableSessions.serviceFeeApplied, true),
          sql`${tableSessions.serviceFeeCents} > 0`,
          gte(tableSessions.closedAt, from),
          lt(tableSessions.closedAt, to),
        ),
      )
      .limit(300);
    for (const c of closed) await recordServiceFee(tenantId, c.id);
  }

  const today = storeDate(new Date());
  const promoted = await db
    .update(financialEntries)
    .set({ status: "SETTLED" as EntryStatus })
    .where(
      and(
        eq(financialEntries.tenantId, tenantId),
        eq(financialEntries.status, "PENDING"),
        sql`${financialEntries.settlementDate} is not null`,
        sql`${financialEntries.settlementDate} <= ${today}`,
      ),
    )
    .returning({ competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate });
  await invalidateDreCache(tenantId, promoted.flatMap(monthsAffected));
  return inserted + promoted.length;
}

/* ------------------------------------------------------------------ */
/* Acerto de motoboy -> razão                                          */
/* ------------------------------------------------------------------ */

/** Lança o repasse (4.02) das entregas acertadas. Idempotente por pedido; nunca lança erro. */
export async function recordCourierPayouts(tenantId: string, orderIds: readonly string[]): Promise<void> {
  if (orderIds.length === 0) return;
  try {
    const rows = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, fee: orders.deliveryFeeCents, createdAt: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, [...orderIds])));
    const settledOn = storeDate(new Date());
    const planned = rows.flatMap((r) => {
      const entry = buildCourierPayoutEntry({
        orderId: r.id,
        orderNumber: r.orderNumber,
        feeCents: r.fee,
        competenceDate: storeDate(r.createdAt),
        settlementDate: settledOn,
      });
      return entry ? [entry] : [];
    });
    await insertPlannedEntries(tenantId, planned, await loadAccounts(tenantId));
  } catch (error) {
    console.error("[finance] falha ao lançar repasse de entregador:", error instanceof Error ? error.message : "erro");
  }
}

/**
 * Taxa de serviço de uma conta de mesa FECHADA, na conta transitória 7.01 (fora da DRE), um lançamento por meio de
 * pagamento. Faz o valor total pago pelo cliente (consumo + taxa) fechar com o extrato bancário sem inflar a receita.
 * Idempotente por conta+meio; nunca lança erro.
 */
export async function recordServiceFee(tenantId: string, sessionId: string): Promise<void> {
  try {
    const [row] = await db
      .select({
        status: tableSessions.status,
        closedAt: tableSessions.closedAt,
        feeCents: tableSessions.serviceFeeCents,
        feeApplied: tableSessions.serviceFeeApplied,
        totalCents: tableSessions.totalCents,
        payments: tableSessions.payments,
        label: diningTables.label,
      })
      .from(tableSessions)
      .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
      .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId)))
      .limit(1);
    if (!row || row.status !== "CLOSED" || !row.closedAt || !row.feeApplied || !((row.feeCents ?? 0) > 0)) return;

    // Planos criados antes do salão não têm as contas 7.0x: o seed só acrescenta o que falta.
    await seedDefaultChartOfAccounts(tenantId);
    const planned = buildServiceFeeEntries({
      sessionId,
      tableLabel: row.label,
      closedOn: storeDate(row.closedAt),
      today: storeDate(new Date()),
      feeCents: row.feeCents ?? 0,
      totalCents: row.totalCents ?? 0,
      payments: (row.payments ?? []).map((p) => ({ method: p.method, amountCents: p.amountCents })),
    });
    await insertPlannedEntries(tenantId, planned, await loadAccounts(tenantId));
  } catch (error) {
    console.error("[finance] falha ao lançar a taxa de serviço:", error instanceof Error ? error.message : "erro");
  }
}

/** Repasse da taxa de serviço aos garçons no acerto (7.02, zera a transitória). Idempotente por acerto; nunca lança erro. */
export async function recordServiceFeePayout(
  tenantId: string,
  input: { waiterId: string; waiterName: string; amountCents: number; settledAt: Date },
): Promise<void> {
  if (!(input.amountCents > 0)) return;
  try {
    await seedDefaultChartOfAccounts(tenantId);
    const entry = buildServiceFeePayoutEntry({
      waiterId: input.waiterId,
      waiterName: input.waiterName,
      amountCents: input.amountCents,
      settledAtIso: input.settledAt.toISOString(),
      settlementDate: storeDate(input.settledAt),
    });
    await insertPlannedEntries(tenantId, entry ? [entry] : [], await loadAccounts(tenantId));
  } catch (error) {
    console.error("[finance] falha ao lançar o repasse da taxa de serviço:", error instanceof Error ? error.message : "erro");
  }
}

/** Lança a comissão (4.04) de um acerto de garçom. Idempotente por acerto; nunca lança erro. */
export async function recordWaiterPayout(
  tenantId: string,
  input: { waiterId: string; waiterName: string; commissionCents: number; settledAt: Date },
): Promise<void> {
  if (!(input.commissionCents > 0)) return;
  try {
    // Planos criados antes do salão não têm a conta 4.04: o seed só acrescenta o que falta.
    await seedDefaultChartOfAccounts(tenantId);
    const entry = buildWaiterPayoutEntry({
      waiterId: input.waiterId,
      waiterName: input.waiterName,
      commissionCents: input.commissionCents,
      settledAtIso: input.settledAt.toISOString(),
      settlementDate: storeDate(input.settledAt),
    });
    await insertPlannedEntries(tenantId, entry ? [entry] : [], await loadAccounts(tenantId));
  } catch (error) {
    console.error("[finance] falha ao lançar comissão de garçom:", error instanceof Error ? error.message : "erro");
  }
}

/* ------------------------------------------------------------------ */
/* Consultas                                                           */
/* ------------------------------------------------------------------ */

export type EntryRow = {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  nature: "CREDIT" | "DEBIT";
  description: string;
  amountCents: number;
  competenceDate: string;
  settlementDate: string | null;
  status: EntryStatus;
  paymentMethod: string | null;
  sourceType: string;
  /** Só lançamentos manuais podem ser editados/cancelados. */
  editable: boolean;
};

const MANUAL = ["EXPENSE_MANUAL", "PURCHASE_MANUAL", "CASH_DRAWER"];

/** Lançamentos que tocam o mês (por competência ou por caixa), com a conta. */
export async function loadEntriesForMonth(tenantId: string, month: string, opts?: { accountId?: string; limit?: number }): Promise<EntryRow[]> {
  const pattern = `${month}-%`;
  const rows = await db
    .select({
      id: financialEntries.id,
      accountId: financialEntries.accountId,
      accountCode: chartOfAccounts.code,
      accountName: chartOfAccounts.name,
      nature: chartOfAccounts.nature,
      description: financialEntries.description,
      amountCents: financialEntries.amountCents,
      competenceDate: financialEntries.competenceDate,
      settlementDate: financialEntries.settlementDate,
      status: financialEntries.status,
      paymentMethod: financialEntries.paymentMethod,
      sourceType: financialEntries.sourceType,
    })
    .from(financialEntries)
    .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
    .where(
      and(
        eq(financialEntries.tenantId, tenantId),
        or(like(financialEntries.competenceDate, pattern), like(financialEntries.settlementDate, pattern)),
        opts?.accountId ? eq(financialEntries.accountId, opts.accountId) : undefined,
      ),
    )
    .orderBy(desc(financialEntries.competenceDate), desc(financialEntries.createdAt))
    .limit(opts?.limit ?? 5000);
  return rows.map((r) => ({ ...r, editable: MANUAL.includes(r.sourceType) && r.status !== "CANCELLED" }));
}
