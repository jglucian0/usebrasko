import { and, desc, eq } from "drizzle-orm";

import { isPeriodLocked, lastDayOfMonth, planClose, planReopen, validateReopenReason, MIN_REOPEN_REASON } from "@/core/finance/closing";
import { storeDate } from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import { accountingLockEvents, financeSettings } from "@/infra/db/schema";

import { invalidateDreCache } from "./ledger";

const brDate = (iso: string) => iso.split("-").reverse().join("/");

/** Último dia fechado do tenant (nulo = sem fechamento). */
export async function loadClosedUntil(tenantId: string): Promise<string | null> {
  const [row] = await db
    .select({ closedUntil: financeSettings.accountingClosedUntil })
    .from(financeSettings)
    .where(eq(financeSettings.tenantId, tenantId))
    .limit(1);
  return row?.closedUntil ?? null;
}

export type PeriodCheck = { ok: true } | { ok: false; error: string };

/**
 * Trava de fechamento: recusa se QUALQUER das datas (competência) cair em período fechado. Sem datas, nem
 * consulta o banco. Datas vazias/nulas são ignoradas (ex.: liquidação ainda não informada).
 */
export async function assertPeriodsOpen(tenantId: string, dates: readonly (string | null | undefined)[]): Promise<PeriodCheck> {
  const real = dates.filter((d): d is string => !!d);
  if (real.length === 0) return { ok: true };
  const closedUntil = await loadClosedUntil(tenantId);
  const locked = real.find((d) => isPeriodLocked(d, closedUntil));
  if (!locked || !closedUntil) return { ok: true };
  return { ok: false, error: `O período até ${brDate(closedUntil)} está fechado e não aceita alterações. O dono pode reabrir o mês em Financeiro → DRE.` };
}

type Actor = { userId: string; name: string };
export type ClosingResult = { ok: true; closedUntil: string | null } | { ok: false; error: string };

/** Grava a nova data de fechamento só se ninguém a mudou no meio (compare-and-swap) e registra a auditoria. */
async function writeClosing(tenantId: string, previous: string | null, next: string | null, event: typeof accountingLockEvents.$inferInsert): Promise<ClosingResult> {
  const current = await loadClosedUntil(tenantId);
  if (current !== previous) return { ok: false, error: "O fechamento mudou enquanto você operava. Recarregue a página." };
  await db.batch([
    db
      .insert(financeSettings)
      .values({ tenantId, settings: {}, accountingClosedUntil: next })
      .onConflictDoUpdate({ target: financeSettings.tenantId, set: { accountingClosedUntil: next, updatedAt: new Date() } }),
    db.insert(accountingLockEvents).values(event),
  ]);
  return { ok: true, closedUntil: next };
}

/** Fecha o mês (precisa ter terminado e ser o seguinte ao último fechado). */
export async function closeMonth(tenantId: string, actor: Actor, month: string): Promise<ClosingResult> {
  const closedUntil = await loadClosedUntil(tenantId);
  const plan = planClose({ month, closedUntil, today: storeDate(new Date()) });
  if (!plan.ok) return { ok: false, error: plan.message };
  const result = await writeClosing(tenantId, closedUntil, plan.closedUntil, {
    tenantId,
    action: "CLOSE",
    month,
    previousClosedUntil: closedUntil,
    newClosedUntil: plan.closedUntil,
    userId: actor.userId,
    userName: actor.name,
  });
  // O relatório fechado passa a ser o oficial: derruba o cache para ser recalculado uma última vez.
  if (result.ok) await invalidateDreCache(tenantId, [month]);
  return result;
}

/** Reabertura explícita (só o último mês fechado), com motivo obrigatório e registro de auditoria. */
export async function reopenMonth(tenantId: string, actor: Actor, month: string, reason: string): Promise<ClosingResult> {
  if (!validateReopenReason(reason)) return { ok: false, error: `Explique o motivo da reabertura (mínimo ${MIN_REOPEN_REASON} caracteres).` };
  const closedUntil = await loadClosedUntil(tenantId);

  // Estado anterior ao fechamento deste mês, gravado na auditoria (sem registro usa o fim do mês anterior).
  const [lastClose] = await db
    .select({ previous: accountingLockEvents.previousClosedUntil })
    .from(accountingLockEvents)
    .where(and(eq(accountingLockEvents.tenantId, tenantId), eq(accountingLockEvents.action, "CLOSE"), eq(accountingLockEvents.newClosedUntil, lastDayOfMonth(month))))
    .orderBy(desc(accountingLockEvents.createdAt))
    .limit(1);

  const plan = planReopen({ month, closedUntil, ...(lastClose ? { previousClosedUntil: lastClose.previous } : {}) });
  if (!plan.ok) return { ok: false, error: plan.message };
  const result = await writeClosing(tenantId, closedUntil, plan.closedUntil, {
    tenantId,
    action: "REOPEN",
    month,
    previousClosedUntil: closedUntil,
    newClosedUntil: plan.closedUntil,
    reason: reason.trim(),
    userId: actor.userId,
    userName: actor.name,
  });
  if (result.ok) await invalidateDreCache(tenantId, [month]);
  return result;
}

export type ClosingEventView = { action: "CLOSE" | "REOPEN"; month: string; userName: string; reason: string | null; createdAt: string };

export async function loadClosingHistory(tenantId: string, limit = 10): Promise<ClosingEventView[]> {
  const rows = await db
    .select()
    .from(accountingLockEvents)
    .where(eq(accountingLockEvents.tenantId, tenantId))
    .orderBy(desc(accountingLockEvents.createdAt))
    .limit(limit);
  return rows.map((r) => ({ action: r.action, month: r.month, userName: r.userName, reason: r.reason, createdAt: r.createdAt.toISOString() }));
}
