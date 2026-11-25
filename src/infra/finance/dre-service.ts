import { and, eq, inArray } from "drizzle-orm";

import { calculateDre, type Dre, type DreAccount, type DreEntry } from "@/core/finance/calculate-dre";
import { buildAccountantCsv, type LedgerExportRow } from "@/core/finance/accountant-export";
import { previousMonth } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";
import { db } from "@/infra/db";
import { monthlyInventorySnapshots, tenants } from "@/infra/db/schema";

import { invalidateDreCache, loadAccounts, loadEntriesForMonth, reconcileMonth } from "./ledger";
import { dreCacheKey, readReportCache, writeReportCache } from "./report-cache";

/** Relatório consolidado do mês: as duas visões prontas (o que vai para o cache R2). */
export type MonthlyDreReport = {
  month: string;
  /** Dia em que foi calculado: o caixa do mês corrente envelhece com o calendário. */
  generatedOn: string;
  competence: Dre;
  cash: Dre;
  closingStockCents: number | null;
  openingStockCents: number | null;
};

const CACHE_VERSION = 1;
type Cached = { v: number; report: MonthlyDreReport };

async function loadInventory(tenantId: string, months: string[]): Promise<Map<string, number>> {
  const rows = await db
    .select({ month: monthlyInventorySnapshots.referenceMonth, cents: monthlyInventorySnapshots.closingStockValueCents })
    .from(monthlyInventorySnapshots)
    .where(and(eq(monthlyInventorySnapshots.tenantId, tenantId), inArray(monthlyInventorySnapshots.referenceMonth, months)));
  return new Map(rows.map((r) => [r.month, r.cents]));
}

async function loadEntriesRaw(tenantId: string, month: string): Promise<DreEntry[]> {
  const rows = await loadEntriesForMonth(tenantId, month);
  return rows.map((r) => ({
    accountId: r.accountId,
    amountCents: r.amountCents,
    competenceDate: r.competenceDate,
    settlementDate: r.settlementDate,
    status: r.status,
  }));
}

async function computeReport(tenantId: string, month: string): Promise<MonthlyDreReport> {
  const today = storeDate(new Date());
  const [accountRows, entries, inventory] = await Promise.all([
    loadAccounts(tenantId),
    loadEntriesRaw(tenantId, month),
    loadInventory(tenantId, [month, previousMonth(month)]),
  ]);
  const accounts: DreAccount[] = accountRows.map((a) => ({ id: a.id, code: a.code, name: a.name, dreGroup: a.dreGroup, nature: a.nature }));
  const closingStockCents = inventory.get(month) ?? null;
  const openingStockCents = inventory.get(previousMonth(month)) ?? null;
  const common = { month, accounts, entries, openingStockCents, closingStockCents };
  return {
    month,
    generatedOn: today,
    competence: calculateDre({ ...common, basis: "COMPETENCE" }),
    cash: calculateDre({ ...common, basis: "CASH", asOf: today }),
    closingStockCents,
    openingStockCents,
  };
}

/**
 * DRE do mês (as duas visões). Reconcilia pedidos pendentes de lançamento, lê o cache R2 e só recalcula se o
 * razão do mês mudou (mutações invalidam a chave). Mês passado fica válido indefinidamente; o corrente vale
 * no dia em que foi gerado (o caixa depende da data de hoje).
 */
export async function loadMonthlyDre(tenantId: string, month: string): Promise<MonthlyDreReport> {
  const today = storeDate(new Date());
  if (month <= today.slice(0, 7)) await reconcileMonth(tenantId, month);

  const key = dreCacheKey(tenantId, month);
  const cached = await readReportCache<Cached>(key);
  const stillValid = cached?.v === CACHE_VERSION && (month < today.slice(0, 7) || cached.report.generatedOn === today);
  if (cached && stillValid) return cached.report;

  const report = await computeReport(tenantId, month);
  await writeReportCache(key, { v: CACHE_VERSION, report } satisfies Cached);
  return report;
}

/** Salva o estoque de fechamento e derruba o cache do mês e do seguinte (que o usa como abertura). */
export async function saveClosingStock(tenantId: string, month: string, cents: number, notes: string | null): Promise<void> {
  await db
    .insert(monthlyInventorySnapshots)
    .values({ tenantId, referenceMonth: month, closingStockValueCents: cents, notes })
    .onConflictDoUpdate({
      target: [monthlyInventorySnapshots.tenantId, monthlyInventorySnapshots.referenceMonth],
      set: { closingStockValueCents: cents, notes, updatedAt: new Date() },
    });
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  await invalidateDreCache(tenantId, [month, next]);
}

export async function loadStockNote(tenantId: string, month: string): Promise<string | null> {
  const [row] = await db
    .select({ notes: monthlyInventorySnapshots.notes })
    .from(monthlyInventorySnapshots)
    .where(and(eq(monthlyInventorySnapshots.tenantId, tenantId), eq(monthlyInventorySnapshots.referenceMonth, month)))
    .limit(1);
  return row?.notes ?? null;
}

/** CSV do contador: DRE do mês na visão escolhida + livro-razão analítico (competência no mês ou caixa no mês). */
export async function buildMonthlyAccountantCsv(tenantId: string, month: string, basis: "COMPETENCE" | "CASH"): Promise<string> {
  const [report, entries, [tenant]] = await Promise.all([
    loadMonthlyDre(tenantId, month),
    loadEntriesForMonth(tenantId, month),
    db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
  ]);
  const today = storeDate(new Date());
  const inScope = entries.filter((e) => {
    if (e.status === "CANCELLED") return false;
    if (basis === "COMPETENCE") return e.competenceDate.startsWith(month);
    return !!e.settlementDate && e.settlementDate.startsWith(month) && e.settlementDate <= today;
  });
  const ledger: LedgerExportRow[] = inScope
    .map((e) => ({
      competenceDate: e.competenceDate,
      settlementDate: e.settlementDate,
      accountCode: e.accountCode,
      accountName: e.accountName,
      nature: e.nature,
      description: e.description,
      paymentMethod: e.paymentMethod,
      amountCents: e.amountCents,
      status: e.status,
    }))
    .sort((a, b) => (basis === "COMPETENCE" ? a.competenceDate.localeCompare(b.competenceDate) : (a.settlementDate ?? "").localeCompare(b.settlementDate ?? "")) || a.accountCode.localeCompare(b.accountCode, "pt-BR", { numeric: true }));
  return buildAccountantCsv({
    dre: basis === "COMPETENCE" ? report.competence : report.cash,
    ledger,
    tenantName: tenant?.name ?? "Loja",
  });
}
