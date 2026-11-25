/**
 * Integração com SQL REAL (PGlite): importação OFX sem duplicar e conciliação N-para-1 (vários lançamentos
 * contra uma transação de repasse), com tolerância, sentido, lançamentos já conciliados e atomicidade.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { bankTransactionEntries, bankTransactions, financeSettings, financialEntries } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accountId, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import {
  confirmBatchMatch,
  confirmMatch,
  createEntryFromTransaction,
  importOfx,
  loadReconciliation,
} from "./reconciliation";

let tenantId: string;
let revenue: string;
let expense: string;
let seq = 0;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  revenue = await accountId(db, tenantId, "1.01");
  expense = await accountId(db, tenantId, "5.01");
});

async function entry(accId: string, amountCents: number, date: string, status: "PENDING" | "SETTLED" = "PENDING") {
  const { db } = await getTestDb();
  const [e] = await db
    .insert(financialEntries)
    .values({ tenantId, accountId: accId, description: "Lançamento " + ++seq, amountCents, competenceDate: date, settlementDate: date, status, sourceType: "EXPENSE_MANUAL", sourceId: "t:" + seq })
    .returning({ id: financialEntries.id });
  return e.id;
}
async function tx(amountCents: number, postedDate: string, label = "Asaas") {
  const { db } = await getTestDb();
  const [t] = await db.insert(bankTransactions).values({ tenantId, bankAccountLabel: label, fitId: "f" + ++seq, postedDate, amountCents, memo: "REPASSE" }).returning({ id: bankTransactions.id });
  return t.id;
}
async function setClosedUntil(value: string) {
  const { db } = await getTestDb();
  await db.insert(financeSettings).values({ tenantId, settings: {}, accountingClosedUntil: value }).onConflictDoUpdate({ target: financeSettings.tenantId, set: { accountingClosedUntil: value } });
}

const OFX = `OFXHEADER:100
DATA:OFXSGML

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0341<ACCTID>1</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260304<TRNAMT>100.00<FITID>A1<MEMO>REPASSE ASAAS</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305<TRNAMT>-8.90<FITID>A2<MEMO>TARIFA</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("importação OFX", () => {
  it("grava as transações e reimportar o mesmo extrato não duplica (FITID por conta)", async () => {
    const first = await importOfx(tenantId, OFX, "Sicredi PJ");
    expect(first).toMatchObject({ ok: true, inserted: 2, alreadyImported: 0 });
    const again = await importOfx(tenantId, OFX, "Sicredi PJ");
    expect(again).toMatchObject({ ok: true, inserted: 0, alreadyImported: 2 });
    const { db } = await getTestDb();
    expect(await db.select().from(bankTransactions)).toHaveLength(2);
    // Outra conta com os mesmos FITIDs é outro extrato.
    expect(await importOfx(tenantId, OFX, "Nubank")).toMatchObject({ ok: true, inserted: 2 });
  });

  it("arquivo que não é OFX devolve erro amigável", async () => {
    expect(await importOfx(tenantId, "<html></html>")).toMatchObject({ ok: false });
  });
});

describe("conciliação N-para-1 (repasse agregado)", () => {
  it("sugere o lote e confirma: liquida todos na data do extrato com vínculos e sem match 1 para 1", async () => {
    const a = await entry(revenue, 3_000, "2026-03-02");
    const b = await entry(revenue, 4_500, "2026-03-02");
    const c = await entry(revenue, 2_500, "2026-03-03");
    const t = await tx(10_000, "2026-03-04");

    const view = await loadReconciliation(tenantId);
    expect(view.transactions.find((x) => x.id === t)?.suggestion).toBeNull();
    expect(view.batchSuggestions[t]).toMatchObject({ sumCents: 10_000, diffCents: 0 });
    expect([...view.batchSuggestions[t].entryIds].sort()).toEqual([a, b, c].sort());

    expect(await confirmBatchMatch(tenantId, t, [a, b, c])).toEqual({ ok: true });

    const { db } = await getTestDb();
    const [row] = await db.select().from(bankTransactions).where(eq(bankTransactions.id, t));
    expect(row).toMatchObject({ reconciliationStatus: "MATCHED", matchedEntryId: null });
    expect(await db.select().from(bankTransactionEntries).where(eq(bankTransactionEntries.transactionId, t))).toHaveLength(3);
    const entries = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    expect(entries.every((e) => e.status === "SETTLED" && e.settlementDate === "2026-03-04")).toBe(true);

    // Os lançamentos conciliados saem da lista de candidatos.
    const after = await loadReconciliation(tenantId);
    expect(Object.keys(after.candidates)).toHaveLength(0);
    expect(after.counts.matched).toBe(1);
  });

  it("diferença de taxa de antecipação passa só dentro da tolerância", async () => {
    const a = await entry(revenue, 6_000, "2026-03-02");
    const b = await entry(revenue, 4_000, "2026-03-02");
    const t = await tx(9_800, "2026-03-04"); // repasse 2% menor
    expect(await confirmBatchMatch(tenantId, t, [a, b])).toMatchObject({ ok: false });
    expect(await confirmBatchMatch(tenantId, t, [a, b], { toleranceBps: 150 })).toMatchObject({ ok: false });
    expect(await confirmBatchMatch(tenantId, t, [a, b], { toleranceBps: 200 })).toEqual({ ok: true });
  });

  it("soma errada é recusada e NADA muda", async () => {
    const a = await entry(revenue, 3_000, "2026-03-02");
    const b = await entry(revenue, 3_000, "2026-03-02");
    const t = await tx(10_000, "2026-03-04");
    const r = await confirmBatchMatch(tenantId, t, [a, b]);
    expect(r).toMatchObject({ ok: false });
    const { db } = await getTestDb();
    expect((await db.select().from(bankTransactions).where(eq(bankTransactions.id, t)))[0].reconciliationStatus).toBe("UNMATCHED");
    expect(await db.select().from(bankTransactionEntries)).toHaveLength(0);
    expect((await db.select().from(financialEntries).where(eq(financialEntries.id, a)))[0].status).toBe("PENDING");
  });

  it("sentido: crédito do extrato não casa com despesa e débito não casa com receita", async () => {
    const rev = await entry(revenue, 5_000, "2026-03-02");
    const exp = await entry(expense, 5_000, "2026-03-02");
    const credit = await tx(10_000, "2026-03-04");
    expect(await confirmBatchMatch(tenantId, credit, [rev, exp])).toMatchObject({ ok: false });
    const debit = await tx(-5_000, "2026-03-04");
    expect(await confirmBatchMatch(tenantId, debit, [rev])).toMatchObject({ ok: false });
    expect(await confirmBatchMatch(tenantId, debit, [exp])).toEqual({ ok: true }); // débito casa despesa
  });

  it("lançamento já conciliado (1 para 1 ou em lote) não entra em outro lote", async () => {
    const a = await entry(revenue, 5_000, "2026-03-02");
    const b = await entry(revenue, 5_000, "2026-03-02");
    const t1 = await tx(5_000, "2026-03-03");
    expect(await confirmMatch(tenantId, t1, a)).toEqual({ ok: true });

    const t2 = await tx(10_000, "2026-03-04");
    expect(await confirmBatchMatch(tenantId, t2, [a, b])).toMatchObject({ ok: false, error: expect.stringContaining("já foi conciliado") });

    const t3 = await tx(5_000, "2026-03-04");
    expect(await confirmBatchMatch(tenantId, t3, [b])).toEqual({ ok: true });
    const t4 = await tx(5_000, "2026-03-05");
    expect(await confirmBatchMatch(tenantId, t4, [b])).toMatchObject({ ok: false });
    // O 1 para 1 também enxerga o vínculo em lote: o mesmo lançamento nunca concilia duas transações.
    expect(await confirmMatch(tenantId, t4, b)).toMatchObject({ ok: false, error: expect.stringContaining("já foi conciliado") });
  });

  it("duas confirmações simultâneas da mesma transação: só uma vale e o lote não fica pela metade", async () => {
    const a = await entry(revenue, 3_000, "2026-03-02");
    const b = await entry(revenue, 7_000, "2026-03-02");
    const t = await tx(10_000, "2026-03-04");
    const results = await Promise.all([confirmBatchMatch(tenantId, t, [a, b]), confirmBatchMatch(tenantId, t, [a, b])]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const { db } = await getTestDb();
    expect(await db.select().from(bankTransactionEntries)).toHaveLength(2); // vínculos de UMA confirmação
  });

  it("lançamento cancelado, repetido na seleção ou de outro tenant é recusado", async () => {
    const { db } = await getTestDb();
    const a = await entry(revenue, 5_000, "2026-03-02");
    const cancelled = await entry(revenue, 5_000, "2026-03-02");
    await db.update(financialEntries).set({ status: "CANCELLED" }).where(eq(financialEntries.id, cancelled));
    const t = await tx(10_000, "2026-03-04");
    expect(await confirmBatchMatch(tenantId, t, [a, cancelled])).toMatchObject({ ok: false });
    expect(await confirmBatchMatch(tenantId, t, [a, a])).toMatchObject({ ok: false });

    const other = await seedTenant(db);
    expect(await confirmBatchMatch(other, t, [a])).toMatchObject({ ok: false }); // transação de outro tenant
  });

  it("sem par 1 para 1 e sem lote que feche: nenhuma sugestão; criar lançamento do extrato respeita a trava de fechamento", async () => {
    const t = await tx(-890, "2026-03-05");
    const view = await loadReconciliation(tenantId);
    expect(view.batchSuggestions[t]).toBeUndefined();

    await setClosedUntil("2026-03-31");
    expect(await createEntryFromTransaction(tenantId, t, expense, "Tarifa bancária")).toMatchObject({ ok: false, error: expect.stringContaining("fechado") });

    const { db } = await getTestDb();
    await db.update(financeSettings).set({ accountingClosedUntil: "2026-02-28" }).where(eq(financeSettings.tenantId, tenantId));
    expect(await createEntryFromTransaction(tenantId, t, expense, "Tarifa bancária")).toEqual({ ok: true });
    const [created] = await db.select().from(financialEntries).where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceType, "BANK_STATEMENT")));
    expect(created).toMatchObject({ amountCents: 890, status: "SETTLED", competenceDate: "2026-03-05" });
  });
});
