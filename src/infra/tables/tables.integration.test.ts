/**
 * Salão com SQL real (PGlite): uma conta aberta por mesa, pedido de mesa com preço do servidor, cliente técnico
 * único, fechamento de conta (cozinha, pagamento, taxa de serviço) e liberação da mesa.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { customers, diningTables, orders, tableSessions } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import {
  closeTableSession,
  createTableOrder,
  loadSessionDetail,
  loadTablesBoard,
  moveTableSession,
  openTableSession,
  releaseTable,
  saveTable,
  findTableByQrToken,
  removeOrDeactivateTable,
  mergeTables,
  unmergeTable,
} from "./tables";

let tenantId: string;
let burger: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
});

async function newTable(label: string) {
  const r = await saveTable(tenantId, { label, seats: 4, area: null });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

describe("mesas e contas", () => {
  it("nome de mesa repetido é recusado", async () => {
    await newTable("1");
    expect(await saveTable(tenantId, { label: "1", seats: 2, area: null })).toEqual({ ok: false, error: "Já existe uma mesa com esse nome." });
  });

  it("no máximo UMA conta aberta por mesa, mesmo com aberturas simultâneas", async () => {
    const { db } = await getTestDb();
    const t = await newTable("1");
    const results = await Promise.all([
      openTableSession({ tenantId, tableId: t, openedBy: "PANEL" }),
      openTableSession({ tenantId, tableId: t, openedBy: "WAITER" }),
      openTableSession({ tenantId, tableId: t, openedBy: "CLIENT" }),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.sessionId : "")));
    expect(ids.size).toBe(1);
    expect(await db.select().from(tableSessions).where(eq(tableSessions.tableId, t))).toHaveLength(1);
  });

  it("o QR acha a mesa só com token válido", async () => {
    const t = await newTable("7");
    const { db } = await getTestDb();
    const [row] = await db.select().from(diningTables).where(eq(diningTables.id, t));
    expect(await findTableByQrToken(row.qrToken)).toMatchObject({ id: t, label: "7", hasOpenSession: false });
    expect(await findTableByQrToken("lixo")).toBeNull();
    expect(await findTableByQrToken("a".repeat(36))).toBeNull();
  });
});

describe("pedido de mesa", () => {
  it("QR em mesa fechada só abre a conta se a loja permitir", async () => {
    const t = await newTable("1");
    const denied = await createTableOrder({ tenantId, tableId: t, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "QR", mayOpenTable: false });
    expect(denied).toEqual({ ok: false, error: "Esta mesa ainda não foi aberta. Chame o garçom." });

    const ok = await createTableOrder({ tenantId, tableId: t, items: [{ productId: burger, quantity: 2, addons: [] }], origin: "QR", mayOpenTable: true });
    expect(ok.ok).toBe(true);
  });

  it("preço vem do servidor, sem frete, tipo DINE_IN, mesa gravada e um só cliente técnico", async () => {
    const { db } = await getTestDb();
    const t = await newTable("12");
    const a = await createTableOrder({ tenantId, tableId: t, items: [{ productId: burger, quantity: 2, addons: [] }], origin: "WAITER", mayOpenTable: true, notes: "sem cebola" });
    const b = await createTableOrder({ tenantId, tableId: t, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.sessionId).toBe(b.sessionId);

    const [order] = await db.select().from(orders).where(eq(orders.id, a.orderId));
    expect(order).toMatchObject({
      deliveryType: "DINE_IN",
      tableLabel: "12",
      origin: "WAITER",
      deliveryFeeCents: 0,
      discountCents: 0,
      subtotalCents: 6000,
      totalCents: 6000,
      status: "RECEIVED",
    });
    expect(order.notes).toBe("[Mesa 12] sem cebola");
    expect(await db.select().from(customers).where(and(eq(customers.tenantId, tenantId), eq(customers.phone, "00000000000")))).toHaveLength(1);
  });

  it("produto inexistente é recusado", async () => {
    const t = await newTable("1");
    const r = await createTableOrder({
      tenantId,
      tableId: t,
      items: [{ productId: "00000000-0000-4000-8000-000000000000", quantity: 1, addons: [] }],
      origin: "WAITER",
      mayOpenTable: true,
    });
    expect(r.ok).toBe(false);
  });

  it("mesa de outra loja não aceita pedido", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    const r = await saveTable(other, { label: "1", seats: 4, area: null });
    if (!r.ok) throw new Error(r.error);
    const res = await createTableOrder({ tenantId, tableId: r.id, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    expect(res).toEqual({ ok: false, error: "Mesa não encontrada." });
  });
});

describe("fechar a conta", () => {
  async function tableWithOrder(label: string, quantity = 2) {
    const t = await newTable(label);
    const r = await createTableOrder({ tenantId, tableId: t, items: [{ productId: burger, quantity, addons: [] }], origin: "WAITER", mayOpenTable: true });
    if (!r.ok) throw new Error(r.error);
    return { t, ...r };
  }
  const setStatus = async (orderId: string, status: "PREPARING" | "READY_FOR_PICKUP" | "CANCELED") => {
    const { db } = await getTestDb();
    await db.update(orders).set({ status }).where(eq(orders.id, orderId));
  };

  it("bloqueia com pedido ainda na cozinha", async () => {
    const x = await tableWithOrder("1");
    const r = await closeTableSession({ tenantId, sessionId: x.sessionId, applyServiceFee: true, payments: [{ method: "PIX", amountCents: 6600 }], closedBy: "Dono" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("na cozinha");
  });

  it("fecha com taxa de serviço, serve os prontos, deixa a mesa a limpar e a libera depois", async () => {
    const { db } = await getTestDb();
    const x = await tableWithOrder("1");
    await setStatus(x.orderId, "READY_FOR_PICKUP");

    const short = await closeTableSession({ tenantId, sessionId: x.sessionId, applyServiceFee: true, payments: [{ method: "PIX", amountCents: 6000 }], closedBy: "Dono" });
    expect(short.ok).toBe(false); // 6000 + 10% = 6600

    const r = await closeTableSession({
      tenantId,
      sessionId: x.sessionId,
      applyServiceFee: true,
      payments: [
        { method: "CASH", amountCents: 3000 },
        { method: "PIX", amountCents: 3600 },
      ],
      closedBy: "Dono",
    });
    expect(r).toMatchObject({ ok: true, bill: { subtotalCents: 6000, serviceFeeCents: 600, totalCents: 6600 }, changeCents: 0 });

    const [order] = await db.select().from(orders).where(eq(orders.id, x.orderId));
    expect(order.status).toBe("DELIVERED");
    expect(order.paymentMethod).toBe("PIX"); // predominante por valor

    const [session] = await db.select().from(tableSessions).where(eq(tableSessions.id, x.sessionId));
    expect(session).toMatchObject({ status: "CLOSED", totalCents: 6600, serviceFeeCents: 600, closedBy: "Dono" });

    let board = await loadTablesBoard(tenantId);
    expect(board.find((b) => b.id === x.t)).toMatchObject({ state: "NEEDS_CLEANING", session: null });

    // Fechar de novo não faz nada.
    expect(await closeTableSession({ tenantId, sessionId: x.sessionId, applyServiceFee: true, payments: [{ method: "PIX", amountCents: 6600 }], closedBy: "Dono" })).toEqual({
      ok: false,
      error: "Esta conta já foi fechada.",
    });

    expect(await releaseTable(tenantId, x.t)).toBe(true);
    board = await loadTablesBoard(tenantId);
    expect(board.find((b) => b.id === x.t)?.state).toBe("FREE");
  });

  it("cliente recusa a taxa de serviço; dinheiro a mais vira troco", async () => {
    const x = await tableWithOrder("1");
    await setStatus(x.orderId, "READY_FOR_PICKUP");
    const r = await closeTableSession({ tenantId, sessionId: x.sessionId, applyServiceFee: false, payments: [{ method: "CASH", amountCents: 10_000 }], closedBy: "Dono" });
    expect(r).toMatchObject({ ok: true, bill: { serviceFeeCents: 0, totalCents: 6000 }, changeCents: 4000 });
  });

  it("pedido cancelado não entra na conta", async () => {
    const x = await tableWithOrder("1");
    const second = await createTableOrder({ tenantId, tableId: x.t, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    if (!second.ok) throw new Error(second.error);
    await setStatus(x.orderId, "READY_FOR_PICKUP");
    await setStatus(second.orderId, "CANCELED");
    const detail = await loadSessionDetail(tenantId, x.sessionId);
    expect(detail?.bill).toMatchObject({ subtotalCents: 6000, ordersCount: 1 });
  });

  it("liberar não mexe em mesa com conta aberta", async () => {
    const x = await tableWithOrder("1");
    expect(await releaseTable(tenantId, x.t)).toBe(false);
  });
});

describe("trocar de mesa e remover", () => {
  it("move a conta e os pedidos; recusa destino ocupado", async () => {
    const { db } = await getTestDb();
    const a = await newTable("1");
    const b = await newTable("2");
    const c = await newTable("3");
    const o1 = await createTableOrder({ tenantId, tableId: a, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    const o2 = await createTableOrder({ tenantId, tableId: b, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    if (!o1.ok || !o2.ok) throw new Error("setup");

    expect(await moveTableSession(tenantId, o1.sessionId, b)).toEqual({ ok: false, error: "A mesa de destino já tem uma conta aberta." });
    expect(await moveTableSession(tenantId, o1.sessionId, c)).toEqual({ ok: true });

    const [order] = await db.select().from(orders).where(eq(orders.id, o1.orderId));
    expect(order.tableLabel).toBe("3");
    const board = await loadTablesBoard(tenantId);
    expect(board.find((x) => x.id === a)?.state).toBe("NEEDS_CLEANING");
    expect(board.find((x) => x.id === c)?.state).toBe("OCCUPIED");
  });

  it("mesa com conta aberta não é removida; com histórico só desativa; sem uso apaga", async () => {
    const { db } = await getTestDb();
    const used = await newTable("1");
    const unused = await newTable("2");
    const o = await createTableOrder({ tenantId, tableId: used, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    if (!o.ok) throw new Error("setup");

    expect(await removeOrDeactivateTable(tenantId, used)).toMatchObject({ ok: false });
    await db.update(orders).set({ status: "READY_FOR_PICKUP" }).where(eq(orders.id, o.orderId));
    await closeTableSession({ tenantId, sessionId: o.sessionId, applyServiceFee: false, payments: [{ method: "PIX", amountCents: 3000 }], closedBy: "x" });
    expect(await removeOrDeactivateTable(tenantId, used)).toEqual({ ok: true, deactivated: true });
    expect(await removeOrDeactivateTable(tenantId, unused)).toEqual({ ok: true, deactivated: false });
    expect(await db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId))).toHaveLength(1);
  });
});

describe("junção de mesas", () => {
  async function party() {
    const main = await newTable("1");
    const extra = await newTable("2");
    const extra2 = await newTable("3");
    const opened = await openTableSession({ tenantId, tableId: main, guests: 10, openedBy: "PANEL" });
    if (!opened.ok) throw new Error(opened.error);
    return { main, extra, extra2, sessionId: opened.sessionId };
  }

  it("junta mesas livres: todas aparecem ocupadas, com a mesma conta, e a principal lista as extras", async () => {
    const p = await party();
    expect(await mergeTables(tenantId, p.sessionId, [p.extra, p.extra2])).toEqual({ ok: true, merged: 2 });
    const board = await loadTablesBoard(tenantId);
    const row = (id: string) => board.find((b) => b.id === id)!;
    expect(row(p.extra)).toMatchObject({ state: "OCCUPIED", mergedInto: "1" });
    expect(row(p.extra).session?.id).toBe(p.sessionId);
    expect(row(p.main).mergedWith.map((m) => m.label).sort()).toEqual(["2", "3"]);
    expect(row(p.main).mergedInto).toBeNull();
  });

  it("recusa mesa com conta aberta, mesa já junta a outra conta e a própria principal", async () => {
    const p = await party();
    const other = await newTable("9");
    const openedOther = await openTableSession({ tenantId, tableId: other, openedBy: "PANEL" });
    if (!openedOther.ok) throw new Error(openedOther.error);
    expect(await mergeTables(tenantId, p.sessionId, [other])).toMatchObject({ ok: false });
    expect(await mergeTables(tenantId, p.sessionId, [p.main])).toMatchObject({ ok: false });
    expect(await mergeTables(tenantId, p.sessionId, [p.extra])).toMatchObject({ ok: true });
    // Outra conta não pode levar a mesma mesa.
    const free = await newTable("10");
    const second = await openTableSession({ tenantId, tableId: free, openedBy: "PANEL" });
    if (!second.ok) throw new Error(second.error);
    expect(await mergeTables(tenantId, second.sessionId, [p.extra])).toEqual({ ok: false, error: "Uma das mesas já está junta a outra conta." });
  });

  it("não abre conta nem troca a conta para uma mesa que está junta", async () => {
    const p = await party();
    await mergeTables(tenantId, p.sessionId, [p.extra]);
    expect(await openTableSession({ tenantId, tableId: p.extra, openedBy: "PANEL" })).toMatchObject({ ok: false });
    expect(await moveTableSession(tenantId, p.sessionId, p.extra)).toMatchObject({ ok: false });
  });

  it("pedido feito da mesa junta (ex.: QR) entra na conta da principal, com a mesa de onde veio", async () => {
    const { db } = await getTestDb();
    const p = await party();
    await mergeTables(tenantId, p.sessionId, [p.extra]);
    const r = await createTableOrder({ tenantId, tableId: p.extra, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "QR", mayOpenTable: false });
    if (!r.ok) throw new Error(r.error);
    expect(r.sessionId).toBe(p.sessionId);
    const [o] = await db.select().from(orders).where(eq(orders.id, r.orderId));
    expect(o).toMatchObject({ tableSessionId: p.sessionId, tableLabel: "2" });
    const [row] = await db.select().from(diningTables).where(eq(diningTables.id, p.extra));
    expect(await findTableByQrToken(row.qrToken)).toMatchObject({ hasOpenSession: true });
  });

  it("fechar a conta deixa TODAS as mesas a limpar e desfaz a junção", async () => {
    const { db } = await getTestDb();
    const p = await party();
    await mergeTables(tenantId, p.sessionId, [p.extra, p.extra2]);
    const o = await createTableOrder({ tenantId, tableId: p.main, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true });
    if (!o.ok) throw new Error(o.error);
    await db.update(orders).set({ status: "READY_FOR_PICKUP" }).where(eq(orders.id, o.orderId));
    const c = await closeTableSession({ tenantId, sessionId: p.sessionId, applyServiceFee: false, payments: [{ method: "PIX", amountCents: 3000 }], closedBy: "Dono" });
    expect(c.ok).toBe(true);
    const board = await loadTablesBoard(tenantId);
    for (const id of [p.main, p.extra, p.extra2]) expect(board.find((b) => b.id === id)).toMatchObject({ state: "NEEDS_CLEANING", mergedInto: null, mergedWith: [] });
  });

  it("separar devolve a mesa e limita o tamanho do grupo", async () => {
    const p = await party();
    await mergeTables(tenantId, p.sessionId, [p.extra]);
    expect(await unmergeTable(tenantId, p.sessionId, p.extra)).toBe(true);
    expect(await unmergeTable(tenantId, p.sessionId, p.extra)).toBe(false);
    expect((await loadTablesBoard(tenantId)).find((b) => b.id === p.extra)?.state).toBe("FREE");
    const many: string[] = [];
    for (let i = 0; i < 11; i++) many.push(await newTable(`M${i}`));
    expect(await mergeTables(tenantId, p.sessionId, many)).toMatchObject({ ok: false });
  });
});
