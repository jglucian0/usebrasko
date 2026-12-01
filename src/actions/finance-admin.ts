"use server";

import { and, eq, inArray } from "drizzle-orm";

import { lastDayOfMonth } from "@/core/finance/closing";
import { storeDate } from "@/core/finance/ledger-rules";
import {
  accountInputSchema,
  accountUpdateSchema,
  closeMonthSchema,
  closeShiftSchema,
  entryIdSchema,
  financeSettingsSchema,
  inventorySchema,
  manualEntrySchema,
  openShiftSchema,
  supplySchema,
  reopenMonthSchema,
  updateEntrySchema,
  withdrawalSchema,
  type ManualEntryInput,
} from "@/core/finance/schemas";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { cashDrawerShifts, cashDrawerSupplies, chartOfAccounts, financeSettings, financialEntries } from "@/infra/db/schema";
import { findOpenShiftDate, loadDrawer, loadShiftHistory, type DrawerView, type ShiftHistoryRow } from "@/infra/finance/drawer";
import { saveClosingStock } from "@/infra/finance/dre-service";
import { assertPeriodsOpen, closeMonth, reopenMonth } from "@/infra/finance/closing";
import { invalidateDreCache, loadAccounts, monthsAffected } from "@/infra/finance/ledger";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Financeiro: somente OWNER. Mutação no razão sempre derruba o cache R2 dos meses afetados. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

const MANUAL = ["EXPENSE_MANUAL", "PURCHASE_MANUAL", "CASH_DRAWER"] as const;

function entryValues(input: ManualEntryInput) {
  const today = storeDate(new Date());
  const status = input.settlementDate && input.settlementDate <= today ? ("SETTLED" as const) : ("PENDING" as const);
  return {
    accountId: input.accountId,
    description: input.description,
    amountCents: input.amountCents,
    competenceDate: input.competenceDate,
    settlementDate: input.settlementDate,
    paymentMethod: input.paymentMethod,
    sourceType: input.sourceType,
    status,
  };
}

async function accountBelongs(tenantId: string, accountId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: chartOfAccounts.id })
    .from(chartOfAccounts)
    .where(and(eq(chartOfAccounts.id, accountId), eq(chartOfAccounts.tenantId, tenantId), eq(chartOfAccounts.active, true)))
    .limit(1);
  return !!row;
}

/* ------------------------------ lançamentos ------------------------------ */

export async function createEntry(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = manualEntrySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await accountBelongs(session.tenantId, parsed.data.accountId))) return failure("Conta não encontrada ou inativa.");
    const open = await assertPeriodsOpen(session.tenantId, [parsed.data.competenceDate]);
    if (!open.ok) return failure(open.error);

    const [row] = await db
      .insert(financialEntries)
      .values({ ...entryValues(parsed.data), tenantId: session.tenantId, sourceId: `manual:${crypto.randomUUID()}` })
      .returning({ id: financialEntries.id });
    await invalidateDreCache(session.tenantId, monthsAffected(parsed.data));
    return success({ id: row.id });
  });
}

export async function updateEntry(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = updateEntrySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await accountBelongs(session.tenantId, parsed.data.entry.accountId))) return failure("Conta não encontrada ou inativa.");

    const [before] = await db
      .select({ competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.id, parsed.data.id),
          eq(financialEntries.tenantId, session.tenantId),
          inArray(financialEntries.sourceType, [...MANUAL]),
        ),
      )
      .limit(1);
    if (!before) return failure("Lançamento não encontrado ou automático (não editável).");
    // Trava de fechamento: vale para a competência de ANTES e de DEPOIS (não dá para mover para dentro nem para fora de mês fechado).
    const open = await assertPeriodsOpen(session.tenantId, [before.competenceDate, parsed.data.entry.competenceDate]);
    if (!open.ok) return failure(open.error);

    await db
      .update(financialEntries)
      .set(entryValues(parsed.data.entry))
      .where(and(eq(financialEntries.id, parsed.data.id), eq(financialEntries.tenantId, session.tenantId)));
    await invalidateDreCache(session.tenantId, [...monthsAffected(before), ...monthsAffected(parsed.data.entry)]);
    return success({ id: parsed.data.id });
  });
}

/** Cancela (não apaga) um lançamento manual: fica no histórico para auditoria. */
export async function cancelEntry(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = entryIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [target] = await db
      .select({ competenceDate: financialEntries.competenceDate })
      .from(financialEntries)
      .where(and(eq(financialEntries.id, parsed.data.id), eq(financialEntries.tenantId, session.tenantId), inArray(financialEntries.sourceType, [...MANUAL])))
      .limit(1);
    if (!target) return failure("Lançamento não encontrado ou automático (não pode ser cancelado).");
    const open = await assertPeriodsOpen(session.tenantId, [target.competenceDate]);
    if (!open.ok) return failure(open.error);
    const rows = await db
      .update(financialEntries)
      .set({ status: "CANCELLED" })
      .where(
        and(
          eq(financialEntries.id, parsed.data.id),
          eq(financialEntries.tenantId, session.tenantId),
          inArray(financialEntries.sourceType, [...MANUAL]),
        ),
      )
      .returning({ competenceDate: financialEntries.competenceDate, settlementDate: financialEntries.settlementDate });
    if (rows.length === 0) return failure("Lançamento não encontrado ou automático (não pode ser cancelado).");
    await invalidateDreCache(session.tenantId, rows.flatMap(monthsAffected));
    return success({ id: parsed.data.id });
  });
}

/* ------------------------------ plano de contas ------------------------------ */

export async function createAccount(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = accountInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [existing] = await db
      .select({ id: chartOfAccounts.id })
      .from(chartOfAccounts)
      .where(and(eq(chartOfAccounts.tenantId, session.tenantId), eq(chartOfAccounts.code, parsed.data.code)))
      .limit(1);
    if (existing) return failure("Já existe uma conta com esse código.");
    const [row] = await db
      .insert(chartOfAccounts)
      .values({ ...parsed.data, tenantId: session.tenantId, isSystem: false })
      .returning({ id: chartOfAccounts.id });
    return success({ id: row.id });
  });
}

/** Renomear/ativar-desativar. Código, grupo e natureza não mudam (alterariam relatórios já fechados). */
export async function updateAccount(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = accountUpdateSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [account] = await db
      .select({ isSystem: chartOfAccounts.isSystem })
      .from(chartOfAccounts)
      .where(and(eq(chartOfAccounts.id, parsed.data.id), eq(chartOfAccounts.tenantId, session.tenantId)))
      .limit(1);
    if (!account) return failure("Conta não encontrada.");
    if (account.isSystem && !parsed.data.active) return failure("Contas do sistema não podem ser desativadas.");
    await db
      .update(chartOfAccounts)
      .set({ name: parsed.data.name, active: parsed.data.active })
      .where(and(eq(chartOfAccounts.id, parsed.data.id), eq(chartOfAccounts.tenantId, session.tenantId)));
    return success({ id: parsed.data.id });
  });
}

export async function deleteAccount(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = entryIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [account] = await db
      .select({ isSystem: chartOfAccounts.isSystem })
      .from(chartOfAccounts)
      .where(and(eq(chartOfAccounts.id, parsed.data.id), eq(chartOfAccounts.tenantId, session.tenantId)))
      .limit(1);
    if (!account) return failure("Conta não encontrada.");
    if (account.isSystem) return failure("Contas do sistema não podem ser excluídas.");
    const [used] = await db
      .select({ id: financialEntries.id })
      .from(financialEntries)
      .where(and(eq(financialEntries.accountId, parsed.data.id), eq(financialEntries.tenantId, session.tenantId)))
      .limit(1);
    if (used) return failure("Esta conta já tem lançamentos. Desative-a em vez de excluir.");
    await db.delete(chartOfAccounts).where(and(eq(chartOfAccounts.id, parsed.data.id), eq(chartOfAccounts.tenantId, session.tenantId)));
    return success({ id: parsed.data.id });
  });
}

/* ------------------------------ parâmetros e inventário ------------------------------ */

export async function saveFinanceSettings(input: unknown): Promise<ActionResult<{ saved: true }>> {
  return guardOwner(async (session) => {
    const parsed = financeSettingsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await db
      .insert(financeSettings)
      .values({ tenantId: session.tenantId, settings: parsed.data })
      .onConflictDoUpdate({ target: financeSettings.tenantId, set: { settings: parsed.data, updatedAt: new Date() } });
    return success({ saved: true as const });
  });
}

export async function saveInventory(input: unknown): Promise<ActionResult<{ saved: true }>> {
  return guardOwner(async (session) => {
    const parsed = inventorySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    // O estoque final altera o CMV do mês: mês fechado não aceita.
    const open = await assertPeriodsOpen(session.tenantId, [lastDayOfMonth(parsed.data.month)]);
    if (!open.ok) return failure(open.error);
    await saveClosingStock(session.tenantId, parsed.data.month, parsed.data.closingStockValueCents, parsed.data.notes);
    return success({ saved: true as const });
  });
}

/* ------------------------------ caixa (gaveta) ------------------------------ */

export async function getDrawer(date: string): Promise<DrawerView | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  return loadDrawer(session.tenantId, /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : storeDate(new Date()));
}

export async function openShift(input: unknown): Promise<ActionResult<{ saved: true }>> {
  return guardOwner(async (session) => {
    const parsed = openShiftSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [shift] = await db
      .select({ closedAt: cashDrawerShifts.closedAt })
      .from(cashDrawerShifts)
      .where(and(eq(cashDrawerShifts.tenantId, session.tenantId), eq(cashDrawerShifts.shiftDate, parsed.data.date)))
      .limit(1);
    if (shift?.closedAt) return failure("O caixa deste dia já foi fechado.");
    await db
      .insert(cashDrawerShifts)
      .values({
        tenantId: session.tenantId,
        shiftDate: parsed.data.date,
        openingCents: parsed.data.openingCents,
        notes: parsed.data.notes ?? null,
        openedByName: session.name,
      })
      .onConflictDoUpdate({
        target: [cashDrawerShifts.tenantId, cashDrawerShifts.shiftDate],
        set: { openingCents: parsed.data.openingCents },
      });
    return success({ saved: true as const });
  });
}

export async function closeShift(input: unknown): Promise<ActionResult<{ saved: true }>> {
  return guardOwner(async (session) => {
    const parsed = closeShiftSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const rows = await db
      .update(cashDrawerShifts)
      .set({ countedCents: parsed.data.countedCents, notes: parsed.data.notes, closedAt: new Date(), closedByName: session.name })
      .where(and(eq(cashDrawerShifts.tenantId, session.tenantId), eq(cashDrawerShifts.shiftDate, parsed.data.date)))
      .returning({ id: cashDrawerShifts.id });
    if (rows.length === 0) return failure("Abra o caixa do dia antes de fechar.");
    return success({ saved: true as const });
  });
}

export type CashRegisterView = {
  drawer: DrawerView;
  /** Há turno aberto agora (o do dia ou um que atravessou a meia-noite). */
  isOpen: boolean;
  operatorName: string;
  expenseAccounts: { id: string; code: string; name: string }[];
  defaultAccountId: string | null;
  history: ShiftHistoryRow[];
};

/** Estado do caixa para o modal da tela de Pedidos. Lido SOB DEMANDA (clique/Atualizar), nunca por polling. */
export async function getCashRegister(): Promise<CashRegisterView | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  const openDate = await findOpenShiftDate(session.tenantId);
  const [drawer, accounts, history] = await Promise.all([
    loadDrawer(session.tenantId, openDate ?? storeDate(new Date())),
    loadAccounts(session.tenantId),
    loadShiftHistory(session.tenantId, 10),
  ]);
  const expenseAccounts = accounts.filter((a) => a.nature === "DEBIT" && a.active).map((a) => ({ id: a.id, code: a.code, name: a.name }));
  return {
    drawer,
    isOpen: drawer.shift !== null && !drawer.shift.closed,
    operatorName: session.name,
    expenseAccounts,
    defaultAccountId: (expenseAccounts.find((a) => a.code === "5.06") ?? expenseAccounts[0])?.id ?? null,
    history,
  };
}

/** Suprimento: dinheiro colocado na gaveta com o turno aberto. */
export async function addSupply(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = supplySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const [shift] = await db
      .select({ id: cashDrawerShifts.id, closedAt: cashDrawerShifts.closedAt })
      .from(cashDrawerShifts)
      .where(and(eq(cashDrawerShifts.id, parsed.data.shiftId), eq(cashDrawerShifts.tenantId, session.tenantId)))
      .limit(1);
    if (!shift) return failure("Caixa não encontrado.");
    if (shift.closedAt) return failure("O caixa já foi fechado.");
    const [row] = await db
      .insert(cashDrawerSupplies)
      .values({ tenantId: session.tenantId, shiftId: shift.id, amountCents: parsed.data.amountCents, reason: parsed.data.reason, createdByName: session.name })
      .returning({ id: cashDrawerSupplies.id });
    return success({ id: row.id });
  });
}

/** Sangria ou compra rápida de balcão paga com dinheiro da gaveta: vira despesa na conta escolhida. */
export async function addWithdrawal(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = withdrawalSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await accountBelongs(session.tenantId, parsed.data.accountId))) return failure("Conta não encontrada ou inativa.");
    const open = await assertPeriodsOpen(session.tenantId, [parsed.data.date]);
    if (!open.ok) return failure(open.error);
    const [row] = await db
      .insert(financialEntries)
      .values({
        tenantId: session.tenantId,
        accountId: parsed.data.accountId,
        description: parsed.data.description,
        amountCents: parsed.data.amountCents,
        competenceDate: parsed.data.date,
        settlementDate: parsed.data.date,
        status: "SETTLED",
        paymentMethod: "CASH",
        sourceType: "CASH_DRAWER",
        sourceId: `drawer:${crypto.randomUUID()}`,
      })
      .returning({ id: financialEntries.id });
    await invalidateDreCache(session.tenantId, [parsed.data.date.slice(0, 7)]);
    return success({ id: row.id });
  });
}

/* ------------------------------ fechamento mensal ------------------------------ */

export async function closeMonthAction(input: unknown): Promise<ActionResult<{ closedUntil: string | null }>> {
  return guardOwner(async (session) => {
    const parsed = closeMonthSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await closeMonth(session.tenantId, { userId: session.userId, name: session.name }, parsed.data.month);
    return result.ok ? success({ closedUntil: result.closedUntil }) : failure(result.error);
  });
}

/** Reabertura explícita: só o último mês fechado, só OWNER, com motivo e registro de auditoria. */
export async function reopenMonthAction(input: unknown): Promise<ActionResult<{ closedUntil: string | null }>> {
  return guardOwner(async (session) => {
    const parsed = reopenMonthSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const result = await reopenMonth(session.tenantId, { userId: session.userId, name: session.name }, parsed.data.month, parsed.data.reason);
    return result.ok ? success({ closedUntil: result.closedUntil }) : failure(result.error);
  });
}
