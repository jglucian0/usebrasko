/** Quadro do garçom com SQL real (PGlite): minhas mesas, pedidos prontos e assinatura estável. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { orders, storeSettings, waiters } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { createTableOrder, openTableSession, saveDineInSettings, saveTable } from "./tables";
import { loadWaiterBoard } from "./waiter-board";

let tenantId: string;
let burger: string;
let carlos: string;
let ana: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never });
  await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true });
  const rows = await db
    .insert(waiters)
    .values([
      { tenantId, name: "Carlos", phone: "44999990001", passwordHash: "x" },
      { tenantId, name: "Ana", phone: "44999990002", passwordHash: "x" },
    ])
    .returning({ id: waiters.id, name: waiters.name });
  carlos = rows.find((r) => r.name === "Carlos")!.id;
  ana = rows.find((r) => r.name === "Ana")!.id;
});

async function table(label: string) {
  const r = await saveTable(tenantId, { label, seats: 4, area: null });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

describe("quadro do garçom", () => {
  it("salão desligado devolve quadro vazio", async () => {
    await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: false });
    expect(await loadWaiterBoard(tenantId, carlos)).toMatchObject({ enabled: false, tables: [] });
  });

  it("marca como minhas só as contas em que eu sou o garçom", async () => {
    const t1 = await table("1");
    const t2 = await table("2");
    await openTableSession({ tenantId, tableId: t1, waiterId: carlos, openedBy: "WAITER" });
    await openTableSession({ tenantId, tableId: t2, waiterId: ana, openedBy: "WAITER" });
    const board = await loadWaiterBoard(tenantId, carlos);
    expect(board?.tables.find((t) => t.label === "1")?.mine).toBe(true);
    expect(board?.tables.find((t) => t.label === "2")?.mine).toBe(false);
  });

  it("pedido do garçom grava a autoria e, pronto, aparece para servir só como meu na mesa dele", async () => {
    const { db } = await getTestDb();
    const t1 = await table("1");
    const r = await createTableOrder({ tenantId, tableId: t1, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", waiterId: carlos, mayOpenTable: true });
    if (!r.ok) throw new Error(r.error);
    const [row] = await db.select().from(orders).where(eq(orders.id, r.orderId));
    expect(row).toMatchObject({ waiterId: carlos, origin: "WAITER", tableLabel: "1" });

    await db.update(orders).set({ status: "READY_FOR_PICKUP" }).where(eq(orders.id, r.orderId));
    const mine = await loadWaiterBoard(tenantId, carlos);
    expect(mine?.ready).toEqual([{ id: r.orderId, orderNumber: r.orderNumber, tableLabel: "1", mine: true }]);
    const other = await loadWaiterBoard(tenantId, ana);
    expect(other?.ready[0]?.mine).toBe(false);
  });

  it("assinatura igual devolve null; mudança no quadro gera outra", async () => {
    const t1 = await table("1");
    const first = await loadWaiterBoard(tenantId, carlos);
    expect(await loadWaiterBoard(tenantId, carlos, first!.signature)).toBeNull();
    await openTableSession({ tenantId, tableId: t1, waiterId: carlos, openedBy: "WAITER" });
    const next = await loadWaiterBoard(tenantId, carlos, first!.signature);
    expect(next?.signature).not.toBe(first!.signature);
  });
});
