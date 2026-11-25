import { and, asc, desc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";

import { suggestBatchMatches, validateBatchMatch, type BatchSuggestion } from "@/core/banking/batch-match";
import { OfxParseError, parseOfx } from "@/core/banking/ofx-parser";
import { suggestMatches, type MatchEntry, type MatchOptions, type MatchSuggestion } from "@/core/banking/reconcile-match";
import { SYSTEM_CODES } from "@/core/finance/chart-of-accounts";
import { addDaysIso } from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import { bankTransactionEntries, bankTransactions, chartOfAccounts, financialEntries } from "@/infra/db/schema";
import { isUniqueViolation } from "@/infra/db/errors";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { invalidateDreCache, monthsAffected } from "@/infra/finance/ledger";

export type BankTx = typeof bankTransactions.$inferSelect;

/** Texto do arquivo: UTF-8 ou, se houver caractere inválido, Windows-1252 (padrão de muitos bancos). */
export function decodeOfxBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export type ImportOfxResult =
  | { ok: true; label: string; inserted: number; alreadyImported: number; duplicatesInFile: number; invalid: number }
  | { ok: false; error: string };

export async function importOfx(tenantId: string, content: string, accountLabel?: string): Promise<ImportOfxResult> {
  let statement;
  try {
    statement = parseOfx(content);
  } catch (error) {
    if (error instanceof OfxParseError) return { ok: false, error: error.message };
    throw error;
  }
  const label = accountLabel?.trim() || [statement.bankId, statement.accountId].filter(Boolean).join("/") || "Conta principal";

  const inserted = await db
    .insert(bankTransactions)
    .values(
      statement.transactions.map((t) => ({
        tenantId,
        bankAccountLabel: label,
        fitId: t.fitId,
        postedDate: t.postedDate,
        amountCents: t.amountCents,
        memo: t.memo.slice(0, 300),
      })),
    )
    .onConflictDoNothing({ target: [bankTransactions.tenantId, bankTransactions.bankAccountLabel, bankTransactions.fitId] })
    .returning({ id: bankTransactions.id });

  return {
    ok: true,
    label,
    inserted: inserted.length,
    alreadyImported: statement.transactions.length - inserted.length,
    duplicatesInFile: statement.duplicatesIgnored,
    invalid: statement.invalidIgnored,
  };
}

export type CandidateEntry = MatchEntry & { description: string; accountCode: string; accountName: string; status: string };

export type ReconciliationView = {
  transactions: (BankTx & { suggestion: MatchSuggestion | null })[];
  candidates: Record<string, CandidateEntry>;
  /** Lote sugerido (N lançamentos → 1 transação) para as transações sem par 1 para 1. */
  batchSuggestions: Record<string, BatchSuggestion>;
  counts: { unmatched: number; matched: number; ignored: number };
};

/**
 * Lançamentos que ainda podem casar com o extrato: não cancelados, ainda sem transação, sem descontos de
 * cupom (nunca passam pelo banco) e na faixa de datas do extrato pendente (± uma semana).
 */
async function loadCandidateEntries(tenantId: string, from: string, to: string): Promise<CandidateEntry[]> {
  const matched = db
    .select({ id: bankTransactions.matchedEntryId })
    .from(bankTransactions)
    .where(and(eq(bankTransactions.tenantId, tenantId), sql`${bankTransactions.matchedEntryId} is not null`));
  const linked = db.select({ id: bankTransactionEntries.entryId }).from(bankTransactionEntries).where(eq(bankTransactionEntries.tenantId, tenantId));
  const rows = await db
    .select({
      id: financialEntries.id,
      description: financialEntries.description,
      amountCents: financialEntries.amountCents,
      competenceDate: financialEntries.competenceDate,
      settlementDate: financialEntries.settlementDate,
      status: financialEntries.status,
      nature: chartOfAccounts.nature,
      accountCode: chartOfAccounts.code,
      accountName: chartOfAccounts.name,
    })
    .from(financialEntries)
    .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
    .where(
      and(
        eq(financialEntries.tenantId, tenantId),
        ne(financialEntries.status, "CANCELLED"),
        ne(chartOfAccounts.code, SYSTEM_CODES.DISCOUNTS),
        notInArray(financialEntries.id, matched),
        notInArray(financialEntries.id, linked),
        sql`coalesce(${financialEntries.settlementDate}, ${financialEntries.competenceDate}) between ${from} and ${to}`,
      ),
    )
    .limit(2000);
  return rows.map((r) => ({
    id: r.id,
    description: r.description,
    amountCents: r.amountCents,
    date: r.settlementDate ?? r.competenceDate,
    direction: r.nature === "CREDIT" ? ("IN" as const) : ("OUT" as const),
    accountCode: r.accountCode,
    accountName: r.accountName,
    status: r.status,
  }));
}

export async function loadReconciliation(tenantId: string, options: MatchOptions = {}): Promise<ReconciliationView> {
  const [pending, counts] = await Promise.all([
    db
      .select()
      .from(bankTransactions)
      .where(and(eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "UNMATCHED")))
      .orderBy(desc(bankTransactions.postedDate), asc(bankTransactions.id))
      .limit(300),
    db
      .select({ status: bankTransactions.reconciliationStatus, n: sql<number>`count(*)`.mapWith(Number) })
      .from(bankTransactions)
      .where(eq(bankTransactions.tenantId, tenantId))
      .groupBy(bankTransactions.reconciliationStatus),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  let candidates: CandidateEntry[] = [];
  if (pending.length > 0) {
    const dates = pending.map((t) => t.postedDate).sort();
    candidates = await loadCandidateEntries(tenantId, addDaysIso(dates[0], -10), addDaysIso(dates[dates.length - 1], 10));
  }
  const txs = pending.map((t) => ({ id: t.id, postedDate: t.postedDate, amountCents: t.amountCents }));
  const suggestions = new Map(suggestMatches(txs, candidates, options).map((s) => [s.txId, s]));
  // Lote só para quem não achou par 1 para 1, e sem reutilizar lançamentos já sugeridos individualmente.
  const usedSingle = new Set([...suggestions.values()].map((s) => s.entryId));
  const batches = suggestBatchMatches(txs, candidates.filter((c) => !usedSingle.has(c.id)), options, new Set(suggestions.keys()));
  return {
    transactions: pending.map((t) => ({ ...t, suggestion: suggestions.get(t.id) ?? null })),
    candidates: Object.fromEntries(candidates.map((c) => [c.id, c])),
    batchSuggestions: Object.fromEntries(batches.map((b) => [b.txId, b])),
    counts: { unmatched: count("UNMATCHED"), matched: count("MATCHED"), ignored: count("IGNORED") },
  };
}

export type ReconcileResult = { ok: true } | { ok: false; error: string };

async function loadPendingTx(tenantId: string, transactionId: string): Promise<BankTx | null> {
  const [tx] = await db
    .select()
    .from(bankTransactions)
    .where(and(eq(bankTransactions.id, transactionId), eq(bankTransactions.tenantId, tenantId)))
    .limit(1);
  return tx ?? null;
}

/** Confirma a conciliação: marca a transação e liquida o lançamento na data do extrato. */
export async function confirmMatch(tenantId: string, transactionId: string, entryId: string): Promise<ReconcileResult> {
  const tx = await loadPendingTx(tenantId, transactionId);
  if (!tx) return { ok: false, error: "Transação não encontrada." };
  if (tx.reconciliationStatus !== "UNMATCHED") return { ok: false, error: "Esta transação já foi tratada." };

  const [entry] = await db
    .select({
      id: financialEntries.id,
      status: financialEntries.status,
      competenceDate: financialEntries.competenceDate,
      settlementDate: financialEntries.settlementDate,
      nature: chartOfAccounts.nature,
    })
    .from(financialEntries)
    .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
    .where(and(eq(financialEntries.id, entryId), eq(financialEntries.tenantId, tenantId)))
    .limit(1);
  if (!entry) return { ok: false, error: "Lançamento não encontrado." };
  if (entry.status === "CANCELLED") return { ok: false, error: "Este lançamento está cancelado." };
  if ((tx.amountCents > 0) !== (entry.nature === "CREDIT")) return { ok: false, error: "Entrada e saída não combinam (crédito × débito)." };

  // O lançamento pode já ter sido conciliado em LOTE (vínculo N-para-1): o índice único do 1 para 1 não vê isso.
  const [inBatch] = await db
    .select({ id: bankTransactionEntries.id })
    .from(bankTransactionEntries)
    .where(and(eq(bankTransactionEntries.tenantId, tenantId), eq(bankTransactionEntries.entryId, entry.id)))
    .limit(1);
  if (inBatch) return { ok: false, error: "Este lançamento já foi conciliado com outra transação." };

  try {
    await db.batch([
      db
        .update(bankTransactions)
        .set({ reconciliationStatus: "MATCHED", matchedEntryId: entry.id })
        .where(and(eq(bankTransactions.id, tx.id), eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "UNMATCHED"))),
      db
        .update(financialEntries)
        .set({ settlementDate: tx.postedDate, status: "SETTLED" })
        .where(and(eq(financialEntries.id, entry.id), eq(financialEntries.tenantId, tenantId))),
    ]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Este lançamento já foi conciliado com outra transação." };
    throw error;
  }
  await invalidateDreCache(tenantId, [
    ...monthsAffected(entry),
    ...monthsAffected({ competenceDate: entry.competenceDate, settlementDate: tx.postedDate }),
  ]);
  return { ok: true };
}

/**
 * Conciliação N-para-1: vários lançamentos (recebimentos do dia) casam com UMA transação (repasse agregado).
 * Valida no servidor sentido, repetição, posse do tenant, lançamentos já conciliados e a soma dentro da
 * tolerância. Tudo num lote transacional: transação, vínculos e liquidação dos lançamentos entram juntos.
 */
export async function confirmBatchMatch(
  tenantId: string,
  transactionId: string,
  entryIds: readonly string[],
  tolerance: { toleranceCents?: number; toleranceBps?: number } = {},
): Promise<ReconcileResult> {
  const ids = [...new Set(entryIds)];
  if (ids.length !== entryIds.length) return { ok: false, error: "Há lançamento repetido na seleção." };

  const tx = await loadPendingTx(tenantId, transactionId);
  if (!tx) return { ok: false, error: "Transação não encontrada." };
  if (tx.reconciliationStatus !== "UNMATCHED") return { ok: false, error: "Esta transação já foi tratada." };

  const entries = ids.length
    ? await db
        .select({
          id: financialEntries.id,
          amountCents: financialEntries.amountCents,
          status: financialEntries.status,
          competenceDate: financialEntries.competenceDate,
          settlementDate: financialEntries.settlementDate,
          nature: chartOfAccounts.nature,
        })
        .from(financialEntries)
        .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
        .where(and(eq(financialEntries.tenantId, tenantId), inArray(financialEntries.id, ids)))
    : [];
  if (entries.length !== ids.length) return { ok: false, error: "Algum lançamento não foi encontrado." };
  if (entries.some((e) => e.status === "CANCELLED")) return { ok: false, error: "Há lançamento cancelado na seleção." };

  const [single, linked] = await Promise.all([
    db.select({ id: bankTransactions.matchedEntryId }).from(bankTransactions).where(and(eq(bankTransactions.tenantId, tenantId), inArray(bankTransactions.matchedEntryId, ids))),
    db.select({ id: bankTransactionEntries.entryId }).from(bankTransactionEntries).where(and(eq(bankTransactionEntries.tenantId, tenantId), inArray(bankTransactionEntries.entryId, ids))),
  ]);
  if (single.length > 0 || linked.length > 0) return { ok: false, error: "Algum lançamento já foi conciliado com outra transação." };

  const check = validateBatchMatch({
    txAmountCents: tx.amountCents,
    entries: entries.map((e) => ({ id: e.id, amountCents: e.amountCents, direction: e.nature === "CREDIT" ? ("IN" as const) : ("OUT" as const) })),
    ...tolerance,
  });
  if (!check.ok) return { ok: false, error: check.message };

  try {
    await db.batch([
      db
        .update(bankTransactions)
        .set({ reconciliationStatus: "MATCHED" })
        .where(and(eq(bankTransactions.id, tx.id), eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "UNMATCHED"))),
      db.insert(bankTransactionEntries).values(ids.map((entryId) => ({ tenantId, transactionId: tx.id, entryId }))),
      db
        .update(financialEntries)
        .set({ settlementDate: tx.postedDate, status: "SETTLED" })
        .where(and(eq(financialEntries.tenantId, tenantId), inArray(financialEntries.id, ids))),
    ]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Algum lançamento já foi conciliado com outra transação." };
    throw error;
  }
  await invalidateDreCache(tenantId, [
    ...entries.flatMap(monthsAffected),
    ...entries.flatMap((e) => monthsAffected({ competenceDate: e.competenceDate, settlementDate: tx.postedDate })),
  ]);
  return { ok: true };
}

/** Cria um lançamento direto do extrato (tarifa, débito automático...) já liquidado, e concilia a transação. */
export async function createEntryFromTransaction(
  tenantId: string,
  transactionId: string,
  accountId: string,
  description: string,
): Promise<ReconcileResult> {
  const tx = await loadPendingTx(tenantId, transactionId);
  if (!tx) return { ok: false, error: "Transação não encontrada." };
  if (tx.reconciliationStatus !== "UNMATCHED") return { ok: false, error: "Esta transação já foi tratada." };

  const [account] = await db
    .select({ id: chartOfAccounts.id, nature: chartOfAccounts.nature, dreGroup: chartOfAccounts.dreGroup })
    .from(chartOfAccounts)
    .where(and(eq(chartOfAccounts.id, accountId), eq(chartOfAccounts.tenantId, tenantId), eq(chartOfAccounts.active, true)))
    .limit(1);
  if (!account) return { ok: false, error: "Conta não encontrada ou inativa." };
  // Aporte/retirada pode entrar ou sair; as demais precisam combinar com o sentido do extrato.
  if (account.dreGroup !== "NON_OPERATIONAL" && (tx.amountCents > 0) !== (account.nature === "CREDIT")) {
    return { ok: false, error: tx.amountCents > 0 ? "Esta transação é uma entrada: escolha uma conta de receita." : "Esta transação é uma saída: escolha uma conta de despesa." };
  }

  const open = await assertPeriodsOpen(tenantId, [tx.postedDate]);
  if (!open.ok) return open;

  const entryId = crypto.randomUUID();
  try {
    await db.batch([
      db.insert(financialEntries).values({
        id: entryId,
        tenantId,
        accountId,
        description,
        amountCents: Math.abs(tx.amountCents),
        competenceDate: tx.postedDate,
        settlementDate: tx.postedDate,
        status: "SETTLED",
        paymentMethod: "TRANSFER",
        sourceType: "BANK_STATEMENT",
        sourceId: `${tx.bankAccountLabel}:${tx.fitId}`,
      }),
      db
        .update(bankTransactions)
        .set({ reconciliationStatus: "MATCHED", matchedEntryId: entryId })
        .where(and(eq(bankTransactions.id, tx.id), eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "UNMATCHED"))),
    ]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Esta transação já virou lançamento." };
    throw error;
  }
  await invalidateDreCache(tenantId, monthsAffected({ competenceDate: tx.postedDate, settlementDate: tx.postedDate }));
  return { ok: true };
}

export async function setTransactionIgnored(tenantId: string, transactionId: string, ignored: boolean): Promise<ReconcileResult> {
  const updated = await db
    .update(bankTransactions)
    .set({ reconciliationStatus: ignored ? "IGNORED" : "UNMATCHED" })
    .where(
      and(
        eq(bankTransactions.id, transactionId),
        eq(bankTransactions.tenantId, tenantId),
        eq(bankTransactions.reconciliationStatus, ignored ? "UNMATCHED" : "IGNORED"),
        isNull(bankTransactions.matchedEntryId),
      ),
    )
    .returning({ id: bankTransactions.id });
  return updated.length > 0 ? { ok: true } : { ok: false, error: "Transação não encontrada ou em outro estado." };
}

/** Ignoradas recentes (para desfazer). */
export async function loadIgnored(tenantId: string, limit = 30): Promise<BankTx[]> {
  return db
    .select()
    .from(bankTransactions)
    .where(and(eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "IGNORED")))
    .orderBy(desc(bankTransactions.postedDate))
    .limit(limit);
}
