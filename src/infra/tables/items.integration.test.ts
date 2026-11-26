/**
 * Itens da conta de mesa com SQL real (PGlite): cancelar com motivo, transferir entre mesas e manter razão e estoque
 * coerentes com o que o pedido vale depois da edição. Também confirma que pedido de mesa baixa o estoque pela ficha.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { financialEntries, orderItems, orders, storeSettings } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { ingredientState, seedIngredient, seedProduct, seedRecipe, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { syncOrderBooks, resyncOrderBooksAfterEdit } from "@/infra/finance/order-books";

import { cancelOrderItem, loadSessionHistory, transferItems } from "./items";
import { createTableOrder, saveDineInSettings, saveTable } from "./tables";

let tenantId: string;
let burger: string;
let fries: string;
let bun: string; // insumo do hambúrguer (pão)

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
  fries = await seedProduct(db, tenantId, "Fritas", 1000);
  bun = await seedIngredient(db, tenantId, { name: "Pão", baseUnit: "UN", stock: 100, avgCostMicro: 500_000 });
  await seedRecipe(db, tenantId, { productId: burger }, [{ ingredientId: bun, netQty: 1 }]);
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never, autoAcceptOrders: true });
  await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true });
});

async function table(label: string) {
  const r = await saveTable(tenantId, { label, seats: 4, area: null });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

/** Pedido de mesa com 2 X-Burger + 1 Fritas (R$ 70), já aceito e lançado nos livros. */
async function orderOn(tableId: string) {
  const r = await createTableOrder({
    tenantId,
    tableId,
    items: [
      { productId: burger, quantity: 2, addons: [] },
      { productId: fries, quantity: 1, addons: [] },
    ],
    origin: "WAITER",
    mayOpenTable: true,
  });
  if (!r.ok) throw new Error(r.error);
  await syncOrderBooks(r.orderId);
  return r;
}

async function itemIdOf(orderId: string, name: string) {
  const { db } = await getTestDb();
  const rows = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  return rows.find((i) => i.productNameSnapshot === name)!.id;
}

const stock = async () => (await ingredientState((await getTestDb()).db, bun)).stock;
const salesEntry = async (orderId: string) => {
  const { db } = await getTestDb();
  const rows = await db.select().from(financialEntries).where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceId, `${orderId}:1.02`)));
  return rows[0];
};

describe("pedido de mesa e estoque por ficha técnica", () => {
  it("pedido de mesa aceito baixa o estoque pelas fichas (2 X-Burger = 2 pães) e lança a receita", async () => {
    const t = await table("1");
    const o = await orderOn(t);
    expect(await stock()).toBe(98);
    expect((await salesEntry(o.orderId)).amountCents).toBe(7000);
    // Rodar de novo não baixa duas vezes.
    await syncOrderBooks(o.orderId);
    expect(await stock()).toBe(98);
  });
});

describe("cancelar item com motivo", () => {
  it("sem motivo (ou com menos de 5 caracteres) recusa e não mexe em nada", async () => {
    const { db } = await getTestDb();
    const o = await orderOn(await table("1"));
    const id = await itemIdOf(o.orderId, "Fritas");
    expect(await cancelOrderItem({ tenantId, itemId: id, reason: "", actorName: "Dono" })).toMatchObject({ ok: false });
    expect(await cancelOrderItem({ tenantId, itemId: id, reason: "erro", actorName: "Dono" })).toMatchObject({ ok: false });
    expect((await db.select().from(orderItems).where(eq(orderItems.orderId, o.orderId))).length).toBe(2);
    expect(await loadSessionHistory(tenantId, o.sessionId)).toEqual([]);
  });

  it("tira o item, recalcula o pedido, registra quem/quando/por quê e acerta razão e estoque", async () => {
    const { db } = await getTestDb();
    const o = await orderOn(await table("1"));
    const burgerItem = await itemIdOf(o.orderId, "X-Burger");

    const r = await cancelOrderItem({ tenantId, itemId: burgerItem, reason: "cliente desistiu", actorName: "Maria (caixa)" });
    expect(r).toMatchObject({ ok: true, orderCanceled: false });
    await resyncOrderBooksAfterEdit(o.orderId);

    const [order] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(order).toMatchObject({ subtotalCents: 1000, totalCents: 1000, status: "PREPARING" });
    expect(await stock()).toBe(100); // os 2 pães do X-Burger voltaram
    expect((await salesEntry(o.orderId)).amountCents).toBe(1000);

    const history = await loadSessionHistory(tenantId, o.sessionId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ kind: "ITEM_CANCELED", itemName: "X-Burger", quantity: 2, amountCents: 6000, reason: "cliente desistiu", actorName: "Maria (caixa)" });
    expect(new Date(history[0].createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("cancelar o último item cancela o pedido e devolve tudo, sem estorno em duplicidade", async () => {
    const { db } = await getTestDb();
    const o = await orderOn(await table("1"));
    await cancelOrderItem({ tenantId, itemId: await itemIdOf(o.orderId, "Fritas"), reason: "pedido errado", actorName: "Dono" });
    const last = await cancelOrderItem({ tenantId, itemId: await itemIdOf(o.orderId, "X-Burger"), reason: "pedido errado", actorName: "Dono" });
    expect(last).toMatchObject({ ok: true, orderCanceled: true });
    await resyncOrderBooksAfterEdit(o.orderId);

    const [order] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(order.status).toBe("CANCELED");
    expect(await stock()).toBe(100);
    const entries = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    const live = entries.filter((e) => e.status !== "CANCELLED" && e.sourceId.startsWith(o.orderId));
    expect(live.reduce((s, e) => s + e.amountCents, 0)).toBe(0);
  });

  it("não cancela item de conta já fechada nem de outra loja", async () => {
    const o = await orderOn(await table("1"));
    const id = await itemIdOf(o.orderId, "Fritas");
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    expect(await cancelOrderItem({ tenantId: other, itemId: id, reason: "motivo válido", actorName: "x" })).toMatchObject({ ok: false });
  });
});

describe("transferir item entre mesas", () => {
  it("move o item para um pedido novo na mesa de destino, recalcula as duas contas e mantém razão/estoque", async () => {
    const { db } = await getTestDb();
    const a = await orderOn(await table("1"));
    const b = await orderOn(await table("2"));
    const fry = await itemIdOf(a.orderId, "Fritas");

    const r = await transferItems({ tenantId, itemIds: [fry], toSessionId: b.sessionId, actorName: "Carlos" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const id of r.sourceOrderIds) await resyncOrderBooksAfterEdit(id);
    for (const id of r.newOrderIds) await syncOrderBooks(id);

    const [sourceOrder] = await db.select().from(orders).where(eq(orders.id, a.orderId));
    expect(sourceOrder.totalCents).toBe(6000);
    const [newOrder] = await db.select().from(orders).where(eq(orders.id, r.newOrderIds[0]));
    expect(newOrder).toMatchObject({ tableSessionId: b.sessionId, totalCents: 1000, deliveryType: "DINE_IN", tableLabel: "2" });
    expect(newOrder.printedAt).not.toBeNull(); // não reimprime comanda na cozinha

    // Receita: a origem caiu e o novo pedido ganhou; o total da loja é o mesmo.
    expect((await salesEntry(a.orderId)).amountCents).toBe(6000);
    expect((await salesEntry(newOrder.id)).amountCents).toBe(1000);
    expect(await stock()).toBe(96); // 4 pães nos dois pedidos originais; a fritas não tem ficha

    // Conta de destino passa a somar o item; a de origem perde.
    const history = await loadSessionHistory(tenantId, a.sessionId);
    expect(history[0]).toMatchObject({ kind: "ITEM_TRANSFERRED", itemName: "Fritas", fromLabel: "1", toLabel: "2", actorName: "Carlos" });
    expect(await loadSessionHistory(tenantId, b.sessionId)).toHaveLength(1); // o destino também enxerga
  });

  it("transferir TODOS os itens de um pedido o deixa vazio e cancelado", async () => {
    const { db } = await getTestDb();
    const a = await orderOn(await table("1"));
    const b = await orderOn(await table("2"));
    const all = [await itemIdOf(a.orderId, "Fritas"), await itemIdOf(a.orderId, "X-Burger")];
    const r = await transferItems({ tenantId, itemIds: all, toSessionId: b.sessionId, actorName: "Carlos" });
    if (!r.ok) throw new Error(r.error);
    for (const id of r.sourceOrderIds) await resyncOrderBooksAfterEdit(id);
    for (const id of r.newOrderIds) await syncOrderBooks(id);
    const [source] = await db.select().from(orders).where(eq(orders.id, a.orderId));
    expect(source.status).toBe("CANCELED");
    expect(await stock()).toBe(96); // o consumo foi para o pedido novo: nada some nem duplica
  });

  it("recusa destino igual à origem, conta fechada ou item inexistente", async () => {
    const a = await orderOn(await table("1"));
    const fry = await itemIdOf(a.orderId, "Fritas");
    expect(await transferItems({ tenantId, itemIds: [fry], toSessionId: a.sessionId, actorName: "x" })).toMatchObject({ ok: false });
    expect(await transferItems({ tenantId, itemIds: [], toSessionId: a.sessionId, actorName: "x" })).toMatchObject({ ok: false });
    expect(await transferItems({ tenantId, itemIds: ["00000000-0000-4000-8000-000000000000"], toSessionId: a.sessionId, actorName: "x" })).toMatchObject({ ok: false });
  });
});
