/**
 * Taxa de serviço no razão e na conciliação OFX (SQL real): o valor TOTAL pago na mesa fecha com o extrato, sem inflar a
 * Receita Bruta (a parcela da taxa fica na conta transitória 7.01 e sai em 7.02 quando o garçom é acertado).
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { bankTransactions, chartOfAccounts, financialEntries, storeSettings, waiters } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { confirmBatchMatch, loadReconciliation } from "@/infra/banking/reconciliation";
import { recordServiceFee } from "@/infra/finance/ledger";
import { syncOrderBooks } from "@/infra/finance/order-books";

import { closeTableSession, createTableOrder, saveDineInSettings, saveTable } from "./tables";
import { settleWaiter } from "./waiter-performance";

let tenantId: string;
let burger: string;
let carlos: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never, autoAcceptOrders: true });
  await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true, waiterCommissionPct: 10 });
  [{ id: carlos }] = await db.insert(waiters).values({ tenantId, name: "Carlos", phone: "44999990001", passwordHash: "x" }).returning({ id: waiters.id });
});

/** Mesa com 2 X-Burger (R$ 60) + 10% de serviço = R$ 66, pagos em Pix. */
async function paidTable() {
  const t = await saveTable(tenantId, { label: "5", seats: 4, area: null });
  if (!t.ok) throw new Error(t.error);
  const o = await createTableOrder({ tenantId, tableId: t.id, items: [{ productId: burger, quantity: 2, addons: [] }], origin: "WAITER", waiterId: carlos, mayOpenTable: true });
  if (!o.ok) throw new Error(o.error);
  await syncOrderBooks(o.orderId);
  const { db } = await getTestDb();
  const { orders } = await import("@/infra/db/schema");
  await db.update(orders).set({ status: "READY_FOR_PICKUP" }).where(eq(orders.id, o.orderId));
  const c = await closeTableSession({ tenantId, sessionId: o.sessionId, applyServiceFee: true, payments: [{ method: "PIX", amountCents: 6600 }], closedBy: "Dono" });
  if (!c.ok) throw new Error(c.error);
  await syncOrderBooks(o.orderId);
  return { ...o, orderId: o.orderId };
}

async function entriesBySource(sourceType: string) {
  const { db } = await getTestDb();
  return db
    .select({ e: financialEntries, code: chartOfAccounts.code, group: chartOfAccounts.dreGroup })
    .from(financialEntries)
    .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
    .where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceType, sourceType as never)));
}

describe("taxa de serviço no razão", () => {
  it("lança a parcela da taxa em 7.01 (transitória), idempotente, sem tocar na Receita Bruta", async () => {
    const s = await paidTable();
    await recordServiceFee(tenantId, s.sessionId);
    await recordServiceFee(tenantId, s.sessionId); // repetir não duplica

    const fee = await entriesBySource("SERVICE_FEE");
    expect(fee).toHaveLength(1);
    expect(fee[0]).toMatchObject({ code: "7.01", group: "PASS_THROUGH" });
    expect(fee[0].e).toMatchObject({ amountCents: 600, paymentMethod: "PIX", status: "SETTLED" });

    // A receita bruta segue só com o consumo (R$ 60) e a taxa nunca entra em conta de receita.
    const { db } = await getTestDb();
    const rows = await db
      .select({ code: chartOfAccounts.code, group: chartOfAccounts.dreGroup, amount: financialEntries.amountCents })
      .from(financialEntries)
      .innerJoin(chartOfAccounts, eq(chartOfAccounts.id, financialEntries.accountId))
      .where(eq(financialEntries.tenantId, tenantId));
    const gross = rows.filter((r) => r.group === "GROSS_REVENUE").reduce((sum, r) => sum + r.amount, 0);
    expect(gross).toBe(6000);
  });

  it("o valor TOTAL pago (consumo + taxa) fecha com o extrato OFX em lote, e a taxa aparece como candidata de entrada", async () => {
    const s = await paidTable();
    await recordServiceFee(tenantId, s.sessionId);
    const { db } = await getTestDb();
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const [tx] = await db
      .insert(bankTransactions)
      .values({ tenantId, bankAccountLabel: "Conta", fitId: "1", postedDate: today, amountCents: 6600, memo: "PIX recebido" })
      .returning({ id: bankTransactions.id });

    const view = await loadReconciliation(tenantId);
    const candidates = Object.values(view.candidates);
    const feeCandidate = candidates.find((c) => c.accountCode === "7.01");
    expect(feeCandidate).toMatchObject({ direction: "IN", amountCents: 600 });
    const sales = candidates.find((c) => c.accountCode === "1.02")!;

    // Venda (R$ 60) + taxa de serviço (R$ 6) = os R$ 66 que o cliente pagou.
    const result = await confirmBatchMatch(tenantId, tx.id, [sales.id, feeCandidate!.id]);
    expect(result).toEqual({ ok: true });
    const [after] = await db.select().from(bankTransactions).where(eq(bankTransactions.id, tx.id));
    expect(after.reconciliationStatus).toBe("MATCHED");
  });
});

describe("repasse da taxa de serviço no acerto do garçom", () => {
  it("o acerto lança a comissão (4.04) e o repasse da taxa (7.02), que zera a conta transitória", async () => {
    const s = await paidTable();
    await recordServiceFee(tenantId, s.sessionId);
    const from = new Date(Date.now() - 86_400_000);
    const to = new Date(Date.now() + 60_000);

    const r = await settleWaiter(tenantId, carlos, from, to);
    expect(r).toMatchObject({ orders: 1, sessions: 1, commissionCents: 600 });

    const payout = await entriesBySource("SERVICE_FEE_PAYOUT");
    expect(payout).toHaveLength(1);
    expect(payout[0]).toMatchObject({ code: "7.02", group: "PASS_THROUGH" });
    expect(payout[0].e.amountCents).toBe(600);

    const inflow = (await entriesBySource("SERVICE_FEE")).reduce((sum, x) => sum + x.e.amountCents, 0);
    expect(inflow - payout[0].e.amountCents).toBe(0); // transitória zerada

    // A comissão continua em 4.04 (custo da DRE) e é outra coisa.
    const commission = await entriesBySource("WAITER_SETTLEMENT");
    expect(commission[0]).toMatchObject({ code: "4.04" });

    // Repetir o acerto não repassa de novo.
    await settleWaiter(tenantId, carlos, from, to);
    expect(await entriesBySource("SERVICE_FEE_PAYOUT")).toHaveLength(1);
  });
});

describe("rede de segurança ao abrir a DRE", () => {
  it("a reconciliação do mês lança a taxa de serviço de conta fechada que escapou do gancho, sem duplicar", async () => {
    const s = await paidTable(); // sem chamar recordServiceFee: simula o gancho que falhou
    expect(await entriesBySource("SERVICE_FEE")).toHaveLength(0);
    const { reconcileMonth } = await import("@/infra/finance/ledger");
    const month = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
    await reconcileMonth(tenantId, month);
    expect(await entriesBySource("SERVICE_FEE")).toHaveLength(1);
    await reconcileMonth(tenantId, month);
    expect(await entriesBySource("SERVICE_FEE")).toHaveLength(1);
    expect(s.sessionId).toBeTruthy();
  });
});
