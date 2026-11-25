/**
 * Integração com SQL REAL (PGlite): baixa atômica de estoque por ficha técnica no pagamento e estorno exato
 * no cancelamento, com idempotência e chamadas simultâneas.
 *
 * Observação honesta: o PGlite tem UMA conexão, então "simultâneo" aqui significa várias chamadas disparadas
 * juntas e serializadas pelo banco. O que se prova é a garantia que vale com N conexões: o índice único do
 * Kardex + a atualização do saldo na MESMA instrução SQL (CTE).
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storeDate } from "@/core/finance/ledger-rules";
import { ingredients, orders, stockMovements } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { ingredientState, seedAddon, seedIngredient, seedOrder, seedProduct, seedRecipe, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { applyMovements, loadLowStock, loadTheoreticalCmvCents, syncOrderStock } from "./stock";

const CARNE_COST = 4_000_000; // R$ 0,04/g (R$ 40/kg) em micro-centavos
const PAO_COST = 50_000_000; // R$ 0,50/un
const BACON_COST = 5_000_000;

let tenantId: string;
let carne: string;
let pao: string;
let bacon: string;
let burger: string;
let baconAddon: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  carne = await seedIngredient(db, tenantId, { name: "Carne", stock: 10_000, avgCostMicro: CARNE_COST });
  pao = await seedIngredient(db, tenantId, { name: "Pão", baseUnit: "UN", stock: 100, avgCostMicro: PAO_COST });
  bacon = await seedIngredient(db, tenantId, { name: "Bacon", stock: 1_000, avgCostMicro: BACON_COST });
  burger = await seedProduct(db, tenantId, "X-Burger");
  baconAddon = await seedAddon(db, tenantId, burger, "Bacon extra");
  // Carne 120 g líquidos com fator 1,25 (perda na grelha) = 150 g brutos; 1 pão; bacon extra 30 g.
  await seedRecipe(db, tenantId, { productId: burger }, [
    { ingredientId: carne, netQty: 120, wasteFactor: "1.250" },
    { ingredientId: pao, netQty: 1 },
  ]);
  await seedRecipe(db, tenantId, { addonId: baconAddon }, [{ ingredientId: bacon, netQty: 30 }]);
});

const stocks = async () => {
  const { db } = await getTestDb();
  return { carne: (await ingredientState(db, carne)).stock, pao: (await ingredientState(db, pao)).stock, bacon: (await ingredientState(db, bacon)).stock };
};
const cancel = async (orderId: string) => {
  const { db } = await getTestDb();
  await db.update(orders).set({ status: "CANCELED" }).where(eq(orders.id, orderId));
};
const paidOrder = async () => {
  const { db } = await getTestDb();
  // 2 X-Burgers, cada um com 1 bacon extra
  return seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: burger, quantity: 2, addons: [{ addonId: baconAddon, quantity: 1 }] }] });
};

describe("baixa por ficha técnica no pagamento", () => {
  it("baixa pelo líquido × fator de correção, com adicionais, e grava o Kardex ao custo médio", async () => {
    const { db } = await getTestDb();
    const order = await paidOrder();
    await syncOrderStock(order.id);

    expect(await stocks()).toEqual({ carne: 10_000 - 300, pao: 98, bacon: 1_000 - 60 });
    const rows = await db.select().from(stockMovements).where(eq(stockMovements.sourceId, order.id));
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.type === "ORDER_OUT" && r.qtyBaseUnit < 0)).toBe(true);
    const byIng = new Map(rows.map((r) => [r.ingredientId, r]));
    expect(byIng.get(carne)).toMatchObject({ qtyBaseUnit: -300, unitCostMicro: CARNE_COST, totalCostCents: 1_200 });
    expect(byIng.get(pao)).toMatchObject({ qtyBaseUnit: -2, totalCostCents: 100 });
    expect(byIng.get(bacon)).toMatchObject({ qtyBaseUnit: -60, totalCostCents: 300 });

    // CMV teórico do mês = soma dos custos baixados.
    expect(await loadTheoreticalCmvCents(tenantId, storeDate(new Date()).slice(0, 7))).toBe(1_600);
  });

  it("idempotente: reprocessar o mesmo pedido não baixa de novo", async () => {
    const order = await paidOrder();
    await syncOrderStock(order.id);
    await syncOrderStock(order.id);
    await syncOrderStock(order.id);
    expect(await stocks()).toEqual({ carne: 9_700, pao: 98, bacon: 940 });
    const { db } = await getTestDb();
    expect(await db.select().from(stockMovements)).toHaveLength(3);
  });

  it("chamadas simultâneas para o mesmo pedido baixam UMA vez", async () => {
    const order = await paidOrder();
    await Promise.all(Array.from({ length: 8 }, () => syncOrderStock(order.id)));
    expect(await stocks()).toEqual({ carne: 9_700, pao: 98, bacon: 940 });
    const { db } = await getTestDb();
    expect(await db.select().from(stockMovements)).toHaveLength(3);
  });

  it("pedidos diferentes ao mesmo tempo não perdem atualização (saldo = inicial − soma)", async () => {
    const { db } = await getTestDb();
    const orders3 = await Promise.all([1, 2, 3].map(() => seedOrder(db, tenantId, { status: "PREPARING", items: [{ productId: burger, quantity: 1 }] })));
    await Promise.all(orders3.map((o) => syncOrderStock(o.id)));
    expect((await stocks()).carne).toBe(10_000 - 3 * 150);
    expect((await stocks()).pao).toBe(100 - 3);
  });

  it("pedido aguardando pagamento ou sem ficha técnica não mexe no estoque", async () => {
    const { db } = await getTestDb();
    const awaiting = await seedOrder(db, tenantId, { status: "AWAITING_PAYMENT", items: [{ productId: burger, quantity: 1 }] });
    const semFicha = await seedProduct(db, tenantId, "Suco");
    const noRecipe = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: semFicha, quantity: 3 }] });
    await syncOrderStock(awaiting.id);
    await syncOrderStock(noRecipe.id);
    expect(await stocks()).toEqual({ carne: 10_000, pao: 100, bacon: 1_000 });
    expect(await db.select().from(stockMovements)).toHaveLength(0);
  });

  it("o saldo reflete a realidade: pode ficar negativo (não trava a cozinha)", async () => {
    const { db } = await getTestDb();
    await db.update(ingredients).set({ currentStockBaseQty: 100 }).where(eq(ingredients.id, carne));
    const order = await paidOrder();
    await syncOrderStock(order.id);
    expect((await stocks()).carne).toBe(100 - 300);
    expect((await loadLowStock(tenantId)).length).toBe(0); // sem mínimo configurado, sem alerta
  });
});

describe("estorno no cancelamento", () => {
  it("devolve EXATAMENTE o que saiu e o Kardex fica como ORDER_CANCEL_IN", async () => {
    const { db } = await getTestDb();
    const order = await paidOrder();
    await syncOrderStock(order.id);
    await cancel(order.id);
    await syncOrderStock(order.id);

    expect(await stocks()).toEqual({ carne: 10_000, pao: 100, bacon: 1_000 });
    const back = await db.select().from(stockMovements).where(eq(stockMovements.sourceType, "ORDER_CANCEL"));
    expect(back).toHaveLength(3);
    expect(back.every((r) => r.type === "ORDER_CANCEL_IN" && r.qtyBaseUnit > 0)).toBe(true);
    // CMV teórico do mês volta a zero (baixa − estorno).
    expect(await loadTheoreticalCmvCents(tenantId, storeDate(new Date()).slice(0, 7))).toBe(0);
  });

  it("idempotente e simultâneo: cancelar várias vezes devolve uma vez só", async () => {
    const order = await paidOrder();
    await syncOrderStock(order.id);
    await cancel(order.id);
    await Promise.all(Array.from({ length: 6 }, () => syncOrderStock(order.id)));
    await syncOrderStock(order.id);
    expect(await stocks()).toEqual({ carne: 10_000, pao: 100, bacon: 1_000 });
    const { db } = await getTestDb();
    expect(await db.select().from(stockMovements).where(eq(stockMovements.sourceType, "ORDER_CANCEL"))).toHaveLength(3);
  });

  it("devolve ao custo da época, mesmo que o custo médio tenha mudado depois", async () => {
    const { db } = await getTestDb();
    const order = await paidOrder();
    await syncOrderStock(order.id);
    await db.update(ingredients).set({ averageCostMicro: CARNE_COST * 2 }).where(eq(ingredients.id, carne)); // compra mais cara depois
    await cancel(order.id);
    await syncOrderStock(order.id);

    const [cancelCarne] = await db.select().from(stockMovements).where(eq(stockMovements.sourceType, "ORDER_CANCEL"));
    const all = await db.select().from(stockMovements).where(eq(stockMovements.sourceType, "ORDER_CANCEL"));
    const carneBack = all.find((r) => r.ingredientId === carne)!;
    expect(cancelCarne).toBeDefined();
    expect(carneBack).toMatchObject({ qtyBaseUnit: 300, unitCostMicro: CARNE_COST, totalCostCents: 1_200 });
    expect((await ingredientState(db, carne)).avg).toBe(CARNE_COST * 2); // o custo médio atual não é recalculado
  });

  it("pedido cancelado antes de baixar nada não devolve estoque", async () => {
    const { db } = await getTestDb();
    const order = await seedOrder(db, tenantId, { status: "CANCELED", items: [{ productId: burger, quantity: 2 }] });
    await syncOrderStock(order.id);
    expect(await stocks()).toEqual({ carne: 10_000, pao: 100, bacon: 1_000 });
    expect(await db.select().from(stockMovements)).toHaveLength(0);
  });
});

describe("applyMovements (SQL atômico)", () => {
  const mv = (ingredientId: string, qty: number, sourceId: string) => ({
    ingredientId,
    type: "ORDER_OUT" as const,
    qtyBaseUnit: qty,
    unitCostMicro: CARNE_COST,
    totalCostCents: 0,
    sourceType: "TESTE",
    sourceId,
  });

  it("repetir a mesma chave (origem, insumo) não altera o saldo e informa 0 alterações", async () => {
    expect(await applyMovements(tenantId, [mv(carne, -100, "x1")])).toBe(1);
    expect(await applyMovements(tenantId, [mv(carne, -100, "x1")])).toBe(0);
    expect((await stocks()).carne).toBe(9_900);
  });

  it("vários movimentos do mesmo insumo na mesma instrução somam no saldo", async () => {
    await applyMovements(tenantId, [mv(carne, -100, "a"), mv(carne, -50, "b"), mv(pao, -1, "a")]);
    expect(await stocks()).toEqual({ carne: 9_850, pao: 99, bacon: 1_000 });
  });

  it("não altera insumo de outro tenant", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    expect(await applyMovements(other, [mv(carne, -100, "z")])).toBe(0);
    expect((await stocks()).carne).toBe(10_000);
  });
});
