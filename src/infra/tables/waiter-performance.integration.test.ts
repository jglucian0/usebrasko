/** Desempenho e acerto de garçom com SQL real (PGlite). */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { financialEntries, orders, storeSettings, tableSessions, waiters } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { closeTableSession, createTableOrder, saveDineInSettings, saveTable } from "./tables";
import { loadWaiterPerformance, settleWaiter } from "./waiter-performance";

let tenantId: string;
let burger: string;
let carlos: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never });
  await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true, waiterCommissionPct: 10 });
  [{ id: carlos }] = await db.insert(waiters).values({ tenantId, name: "Carlos", phone: "44999990001", passwordHash: "x" }).returning({ id: waiters.id });
});

/** Mesa com um pedido de 2 X-Burger (R$ 60) do Carlos, servido e com a conta paga. */
async function closedTable(label: string) {
  const { db } = await getTestDb();
  const t = await saveTable(tenantId, { label, seats: 4, area: null });
  if (!t.ok) throw new Error(t.error);
  const o = await createTableOrder({ tenantId, tableId: t.id, items: [{ productId: burger, quantity: 2, addons: [] }], origin: "WAITER", waiterId: carlos, mayOpenTable: true });
  if (!o.ok) throw new Error(o.error);
  await db.update(orders).set({ status: "READY_FOR_PICKUP" }).where(eq(orders.id, o.orderId));
  const c = await closeTableSession({ tenantId, sessionId: o.sessionId, applyServiceFee: true, payments: [{ method: "PIX", amountCents: 6600 }], closedBy: "Dono" });
  if (!c.ok) throw new Error(c.error);
  return o;
}

const window = () => [new Date(Date.now() - 86_400_000), new Date(Date.now() + 60_000)] as const;

describe("desempenho do garçom", () => {
  it("soma vendas, mesas, comissão e taxa de serviço a acertar", async () => {
    await closedTable("1");
    await closedTable("2");
    const [from, to] = window();
    const report = await loadWaiterPerformance(tenantId, from, to);
    const row = report.rows.find((r) => r.name === "Carlos")!;
    expect(row).toMatchObject({ revenueCents: 12000, orders: 2, tables: 2, avgTicketCents: 6000, commissionCents: 1200, pendingCommissionCents: 1200, pendingServiceFeeCents: 1200 });
  });

  it("acertar zera o pendente e repetir não duplica", async () => {
    await closedTable("1");
    const [from, to] = window();
    expect(await settleWaiter(tenantId, carlos, from, to)).toEqual({ orders: 1, sessions: 1, commissionCents: 600 });
    const { db } = await getTestDb();
    const ledger = await db.select().from(financialEntries).where(eq(financialEntries.sourceType, "WAITER_SETTLEMENT"));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ amountCents: 600, status: "SETTLED" });
    const after = (await loadWaiterPerformance(tenantId, from, to)).rows[0];
    expect(after.pendingCommissionCents).toBe(0);
    expect(after.pendingServiceFeeCents).toBe(0);
    expect(after.commissionCents).toBe(600); // o total do período continua aparecendo
    expect(await settleWaiter(tenantId, carlos, from, to)).toEqual({ orders: 0, sessions: 0, commissionCents: 0 });
    expect(await db.select().from(financialEntries).where(eq(financialEntries.sourceType, "WAITER_SETTLEMENT"))).toHaveLength(1);
  });

  it("conta ainda aberta não entra no acerto", async () => {
    const { db } = await getTestDb();
    const t = await saveTable(tenantId, { label: "9", seats: 4, area: null });
    if (!t.ok) throw new Error(t.error);
    const o = await createTableOrder({ tenantId, tableId: t.id, items: [{ productId: burger, quantity: 1, addons: [] }], origin: "WAITER", waiterId: carlos, mayOpenTable: true });
    if (!o.ok) throw new Error(o.error);
    const [from, to] = window();
    expect((await loadWaiterPerformance(tenantId, from, to)).rows[0].pendingCommissionCents).toBe(0);
    expect(await settleWaiter(tenantId, carlos, from, to)).toEqual({ orders: 0, sessions: 0, commissionCents: 0 });
    const [row] = await db.select().from(orders).where(and(eq(orders.id, o.orderId)));
    expect(row.waiterSettledAt).toBeNull();
    expect((await db.select().from(tableSessions).where(eq(tableSessions.id, o.sessionId)))[0].waiterFeeSettledAt).toBeNull();
  });
});
