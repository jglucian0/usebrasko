/**
 * Entrada de compra manual (sem nota): SQL real. Compras com preços diferentes do mesmo insumo recalculam o custo
 * médio ponderado; o valor pago vai para o razão (3.01/3.02) e respeita o fechamento do mês.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { financeSettings, financialEntries, stockMovements } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { ingredientState, seedIngredient, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { recordManualPurchase } from "./manual-purchase";

let tenantId: string;
beforeEach(async () => {
  await resetTestDb();
  tenantId = await seedTenant((await getTestDb()).db);
});

const base = { unit: "UN", factor: null, date: "2026-11-20", paid: true, paymentMethod: "PIX" as const };

describe("recordManualPurchase", () => {
  it("duas compras com preços diferentes: custo médio ponderado, estoque somado e um lançamento por compra", async () => {
    const { db } = await getTestDb();
    const agua = await seedIngredient(db, tenantId, { name: "Água", baseUnit: "UN", stock: 12, avgCostMicro: 140_000_000 }); // 12 un a R$ 1,40

    const a = await recordManualPurchase(tenantId, { ...base, ingredientId: agua, qty: 24, totalCents: 4320 }); // R$ 1,80/un
    expect(a).toMatchObject({ ok: true, totalCents: 4320 });
    // (12 × 140.000.000 + 4320 × 1.000.000) / 36 = 166.666.666,67 -> R$ 1,67/un
    expect(await ingredientState(db, agua)).toEqual({ stock: 36, avg: 166_666_667 });

    const b = await recordManualPurchase(tenantId, { ...base, ingredientId: agua, qty: 12, totalCents: 1800 }); // R$ 1,50/un
    expect(b.ok).toBe(true);
    const state = await ingredientState(db, agua);
    expect(state.stock).toBe(48);
    expect(state.avg).toBe(Math.round((36 * 166_666_667 + 1800 * 1_000_000) / 48));

    expect(await db.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId))).toHaveLength(2);
    const entries = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => [e.sourceType, e.amountCents, e.status, e.competenceDate, e.settlementDate]).sort()).toEqual(
      [
        ["PURCHASE_MANUAL", 1800, "SETTLED", "2026-11-20", "2026-11-20"],
        ["PURCHASE_MANUAL", 4320, "SETTLED", "2026-11-20", "2026-11-20"],
      ].sort(),
    );
  });

  it("converte kg -> g e aceita embalagem com fator; a conta vem do insumo", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    const r = await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "KG", qty: 2.5, totalCents: 10_000 });
    expect(r.ok).toBe(true);
    expect(await ingredientState(db, queijo)).toEqual({ stock: 2500, avg: 4_000_000 });

    const pct = await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "EMB", factor: 500, qty: 2, totalCents: 1000 });
    expect(pct.ok).toBe(true);
    expect((await ingredientState(db, queijo)).stock).toBe(3500);
  });

  it("sem fator para embalagem, valor zero ou insumo de outro tenant: recusa sem gravar nada", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    const other = await seedTenant(db);
    expect(await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "EMB", qty: 1, totalCents: 500 })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "KG", qty: 1, totalCents: 0 })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await recordManualPurchase(other, { ...base, ingredientId: queijo, unit: "KG", qty: 1, totalCents: 500 })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await db.select().from(stockMovements)).toHaveLength(0);
    expect(await db.select().from(financialEntries)).toHaveLength(0);
  });

  it("mês fechado: recusa e não grava nada", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    await db.insert(financeSettings).values({ tenantId, settings: {}, accountingClosedUntil: "2026-11-30" });
    const r = await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "KG", qty: 1, totalCents: 500 });
    expect(r).toMatchObject({ ok: false, code: "PERIOD_CLOSED" });
    expect(await ingredientState(db, queijo)).toEqual({ stock: 0, avg: 0 });
    expect(await db.select().from(financialEntries)).toHaveLength(0);
  });

  it("compra ainda não paga fica pendente, sem data de caixa", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    await recordManualPurchase(tenantId, { ...base, ingredientId: queijo, unit: "KG", qty: 1, totalCents: 500, paid: false, paymentMethod: null });
    const [e] = await db.select().from(financialEntries);
    expect(e).toMatchObject({ status: "PENDING", settlementDate: null, paymentMethod: null });
  });
});
