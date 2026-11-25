/**
 * Integração com SQL REAL (PGlite): taxa real do gateway no razão (4.01), provisão de imposto parametrizada
 * (2.03) e trava de fechamento mensal com auditoria.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storeDate } from "@/core/finance/ledger-rules";
import { accountingLockEvents, financeSettings, financialEntries, payments, stockMovements } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accessKey, nfeXml } from "@/test/nfe-fixture";
import { seedIngredient, seedOrder, seedPayment, seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { importNfe } from "@/infra/inventory/purchase";
import { saveTaxSettings } from "@/infra/tax/tax-settings";
import { resolveTaxSettings } from "@/core/tax/das";

import { assertPeriodsOpen, closeMonth, loadClosedUntil, loadClosingHistory, reopenMonth } from "./closing";
import { reconcileMonth, syncOrderLedger } from "./ledger";
import { adjustPaymentFeeEntry } from "./payment-fee";

const actor = { userId: "11111111-1111-4111-8111-111111111111", name: "Dona Maria" };
let tenantId: string;

beforeEach(async () => {
  await resetTestDb();
  tenantId = await seedTenant((await getTestDb()).db);
});

async function entriesOf(sourceType: string, sourceId?: string) {
  const { db } = await getTestDb();
  const rows = await db.select().from(financialEntries).where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceType, sourceType as never)));
  return sourceId ? rows.filter((r) => r.sourceId === sourceId) : rows;
}
async function setClosedUntil(value: string | null) {
  const { db } = await getTestDb();
  await db
    .insert(financeSettings)
    .values({ tenantId, settings: {}, accountingClosedUntil: value })
    .onConflictDoUpdate({ target: financeSettings.tenantId, set: { accountingClosedUntil: value } });
}
async function paidPixOrder(feeCents: number | null = null) {
  const { db } = await getTestDb();
  const product = await seedProduct(db, tenantId, "X-Burger");
  const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: product, quantity: 2 }] }); // 6.000
  await seedPayment(db, order.id, 6_000, "RECEIVED", feeCents);
  return order;
}

describe("taxa real do Asaas no razão (4.01)", () => {
  it("sem taxa real o lançamento nasce com a estimativa; depois o ajuste troca pelo valor real (mesma chave)", async () => {
    const order = await paidPixOrder();
    await syncOrderLedger(order.id);
    const [estimated] = await entriesOf("PAYMENT_FEE", order.id);
    expect(estimated.amountCents).toBe(199); // PIX: R$ 1,99 fixo (padrão)

    expect(await adjustPaymentFeeEntry(tenantId, order.id, 99)).toBe("updated");
    const [real] = await entriesOf("PAYMENT_FEE", order.id);
    expect(real).toMatchObject({ id: estimated.id, amountCents: 99, status: "SETTLED" });
    expect(await entriesOf("PAYMENT_FEE")).toHaveLength(1); // continua UM lançamento (idempotência)
  });

  it("ajustar de novo com o mesmo valor não muda nada", async () => {
    const order = await paidPixOrder();
    await syncOrderLedger(order.id);
    await adjustPaymentFeeEntry(tenantId, order.id, 99);
    expect(await adjustPaymentFeeEntry(tenantId, order.id, 99)).toBe("unchanged");
    expect(await entriesOf("PAYMENT_FEE")).toHaveLength(1);
  });

  it("taxa real zero cancela o lançamento; uma taxa positiva depois o reativa", async () => {
    const order = await paidPixOrder();
    await syncOrderLedger(order.id);
    expect(await adjustPaymentFeeEntry(tenantId, order.id, 0)).toBe("cancelled");
    expect((await entriesOf("PAYMENT_FEE", order.id))[0].status).toBe("CANCELLED");
    expect(await adjustPaymentFeeEntry(tenantId, order.id, 120)).toBe("updated");
    expect((await entriesOf("PAYMENT_FEE", order.id))[0]).toMatchObject({ amountCents: 120, status: "SETTLED" });
  });

  it("taxa real já gravada no pagamento: o razão NASCE com ela (webhook antes do razão)", async () => {
    const order = await paidPixOrder(87);
    await syncOrderLedger(order.id);
    expect((await entriesOf("PAYMENT_FEE", order.id))[0].amountCents).toBe(87);
  });

  it("taxa real zero gravada: não cria lançamento de taxa", async () => {
    const order = await paidPixOrder(0);
    await syncOrderLedger(order.id);
    expect(await entriesOf("PAYMENT_FEE")).toHaveLength(0);
    expect((await entriesOf("ORDER")).length).toBeGreaterThan(0); // a receita foi lançada normalmente
  });

  it("sem lançamento ainda o ajuste não faz nada; sem pedido/tenant correto também não", async () => {
    const order = await paidPixOrder();
    expect(await adjustPaymentFeeEntry(tenantId, order.id, 99)).toBe("unchanged");
    await syncOrderLedger(order.id);
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    expect(await adjustPaymentFeeEntry(other, order.id, 50)).toBe("unchanged"); // outro tenant
    expect((await entriesOf("PAYMENT_FEE", order.id))[0].amountCents).toBe(199);
  });

  it("mês fechado não é alterado pela taxa real", async () => {
    const order = await paidPixOrder();
    await syncOrderLedger(order.id);
    await setClosedUntil("2099-12-31");
    expect(await adjustPaymentFeeEntry(tenantId, order.id, 99)).toBe("unchanged");
    expect((await entriesOf("PAYMENT_FEE", order.id))[0].amountCents).toBe(199);
  });

  it("a coluna payments.provider_fee_cents guarda a taxa e o razão a lê só de pagamentos pagos", async () => {
    const { db } = await getTestDb();
    const order = await paidPixOrder();
    await db.update(payments).set({ providerFeeCents: 55, status: "PENDING" }).where(eq(payments.orderId, order.id));
    await syncOrderLedger(order.id);
    expect((await entriesOf("PAYMENT_FEE", order.id))[0].amountCents).toBe(199); // pagamento pendente: ignora a taxa
  });
});

describe("provisão de imposto parametrizada (2.03) com monofásico/ST", () => {
  it("DAS só sobre a receita tributada integralmente", async () => {
    const { db } = await getTestDb();
    const burger = await seedProduct(db, tenantId, "X-Burger");
    const beer = await seedProduct(db, tenantId, "Cerveja");
    await saveTaxSettings(tenantId, resolveTaxSettings({ taxRegime: "SIMPLES_NACIONAL", effectiveDasRateBps: 450, monophasicProductIds: [beer] }));
    const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: burger, quantity: 1, unitPriceCents: 4_000 }, { productId: beer, quantity: 1, unitPriceCents: 1_000 }] });
    await seedPayment(db, order.id, 5_000);
    await syncOrderLedger(order.id);
    const [tax] = await entriesOf("ORDER", order.id + ":2.03");
    expect(tax.amountCents).toBe(180); // 4,50% de R$ 40,00 (a cerveja de R$ 10,00 fica fora da base)
  });

  it("sem configuração salva vale a alíquota global antiga (0% por padrão: sem lançamento)", async () => {
    const order = await paidPixOrder();
    await syncOrderLedger(order.id);
    expect(await entriesOf("ORDER", order.id + ":2.03")).toHaveLength(0);
  });
});

describe("trava de fechamento mensal", () => {
  it("fecha meses em sequência, grava auditoria e bloqueia datas até o último dia fechado", async () => {
    expect(await closeMonth(tenantId, actor, "2026-02")).toEqual({ ok: true, closedUntil: "2026-02-28" });
    expect(await loadClosedUntil(tenantId)).toBe("2026-02-28");
    expect(await closeMonth(tenantId, actor, "2026-04")).toMatchObject({ ok: false }); // pulou março
    expect(await closeMonth(tenantId, actor, "2026-02")).toMatchObject({ ok: false }); // já fechado
    expect(await closeMonth(tenantId, actor, "2026-03")).toEqual({ ok: true, closedUntil: "2026-03-31" });

    expect((await assertPeriodsOpen(tenantId, ["2026-03-31"])).ok).toBe(false);
    expect((await assertPeriodsOpen(tenantId, ["2026-01-15"])).ok).toBe(false);
    expect((await assertPeriodsOpen(tenantId, ["2026-04-01"])).ok).toBe(true);
    expect((await assertPeriodsOpen(tenantId, [null, undefined])).ok).toBe(true);
    const blocked = await assertPeriodsOpen(tenantId, ["2026-04-10", "2026-03-10"]);
    expect(blocked.ok === false && blocked.error).toContain("31/03/2026");
  });

  it("não fecha o mês corrente nem futuro", async () => {
    const current = storeDate(new Date()).slice(0, 7);
    expect(await closeMonth(tenantId, actor, current)).toMatchObject({ ok: false });
    expect(await loadClosedUntil(tenantId)).toBeNull();
  });

  it("reabertura: só o último mês, com motivo, voltando ao estado anterior da auditoria", async () => {
    await closeMonth(tenantId, actor, "2026-02");
    await closeMonth(tenantId, actor, "2026-03");

    expect(await reopenMonth(tenantId, actor, "2026-02", "Nota lançada no mês errado")).toMatchObject({ ok: false }); // não é o último
    expect(await reopenMonth(tenantId, actor, "2026-03", "curto")).toMatchObject({ ok: false }); // sem motivo
    expect(await reopenMonth(tenantId, actor, "2026-03", "Nota lançada no mês errado")).toEqual({ ok: true, closedUntil: "2026-02-28" });
    expect(await reopenMonth(tenantId, actor, "2026-02", "Conferência com o contador")).toEqual({ ok: true, closedUntil: null });
    expect(await loadClosedUntil(tenantId)).toBeNull();
    expect((await assertPeriodsOpen(tenantId, ["2026-01-01"])).ok).toBe(true);

    const { db } = await getTestDb();
    const events = await db.select().from(accountingLockEvents).where(eq(accountingLockEvents.tenantId, tenantId));
    expect(events.map((e) => e.action).sort()).toEqual(["CLOSE", "CLOSE", "REOPEN", "REOPEN"]);
    const reopen = events.find((e) => e.action === "REOPEN" && e.month === "2026-03")!;
    expect(reopen).toMatchObject({ userName: "Dona Maria", userId: actor.userId, reason: "Nota lançada no mês errado", previousClosedUntil: "2026-03-31", newClosedUntil: "2026-02-28" });
    expect((await loadClosingHistory(tenantId)).length).toBe(4);
  });

  it("importar NF-e com emissão em mês fechado é recusado e não grava nada", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    await closeMonth(tenantId, actor, "2026-02");
    const xml = nfeXml({
      key: accessKey(21),
      items: [{ n: 1, cProd: "QJ", xProd: "QUEIJO", uCom: "KG", qCom: "1.0000", vUnCom: "10.0000", vProd: "10.00" }],
      vNF: "10.00",
      dhEmi: "2026-02-20T10:00:00-03:00",
    });
    const r = await importNfe(tenantId, xml, [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], { paid: false, settlementDate: null, method: null });
    expect(r).toMatchObject({ ok: false, code: "PERIOD_CLOSED" });
    expect(await db.select().from(stockMovements)).toHaveLength(0);
    expect(await db.select().from(financialEntries)).toHaveLength(0);

    // Mesma nota com emissão no mês aberto passa.
    const ok = await importNfe(tenantId, xml.replace("2026-02-20", "2026-03-20"), [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], { paid: false, settlementDate: null, method: null });
    expect(ok.ok).toBe(true);
  });

  it("a reconciliação do mês (ao abrir a DRE) não lança pedidos em mês fechado", async () => {
    const order = await paidPixOrder();
    const month = storeDate(new Date()).slice(0, 7);
    await setClosedUntil("2099-12-31");
    await reconcileMonth(tenantId, month);
    expect(await entriesOf("ORDER")).toHaveLength(0);

    await setClosedUntil(null);
    await reconcileMonth(tenantId, month);
    expect((await entriesOf("ORDER")).length).toBeGreaterThan(0);
    expect(order.id).toBeTruthy();
  });

  it("não vaza entre tenants", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    await closeMonth(tenantId, actor, "2026-02");
    expect(await loadClosedUntil(other)).toBeNull();
    expect((await assertPeriodsOpen(other, ["2026-01-10"])).ok).toBe(true);
  });
});
