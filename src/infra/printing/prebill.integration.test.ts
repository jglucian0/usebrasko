/** Pré-conta na fila de impressão (SQL real): só entra com agente online, uma cópia, e só para conta aberta. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DINE_IN_SETTINGS } from "@/core/store/dine-in-settings";
import { printAgents, printJobs, storeSettings } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { createTableOrder, mergeTables, openTableSession, saveDineInSettings, saveTable } from "@/infra/tables/tables";

import { enqueuePreBill } from "./prebill";

let tenantId: string;
let burger: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  burger = await seedProduct(db, tenantId, "X-Burger", 3000);
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never });
  await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true });
});

async function sessionWithOrder(label = "12") {
  const t = await saveTable(tenantId, { label, seats: 4, area: null });
  if (!t.ok) throw new Error(t.error);
  const o = await createTableOrder({ tenantId, tableId: t.id, items: [{ productId: burger, quantity: 2, addons: [] }], origin: "WAITER", mayOpenTable: true });
  if (!o.ok) throw new Error(o.error);
  return { tableId: t.id, sessionId: o.sessionId };
}

async function agent(online: boolean) {
  const { db } = await getTestDb();
  await db.insert(printAgents).values({ tenantId, tokenHash: "h".repeat(64), lastSeenAt: online ? new Date() : new Date(Date.now() - 10 * 60_000) });
}

describe("enqueuePreBill", () => {
  it("sem agente de impressão online: não enfileira nada (nada fica acumulado para imprimir depois)", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder();
    expect(await enqueuePreBill(tenantId, s.sessionId)).toEqual({ ok: false, reason: "NO_AGENT" });
    await agent(false);
    expect(await enqueuePreBill(tenantId, s.sessionId)).toEqual({ ok: false, reason: "NO_AGENT" });
    expect(await db.select().from(printJobs)).toHaveLength(0);
  });

  it("com agente online enfileira UMA conferência (kind PREBILL) com os bytes prontos", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder();
    await agent(true);
    const r = await enqueuePreBill(tenantId, s.sessionId);
    expect(r).toMatchObject({ ok: true });
    const jobs = await db.select().from(printJobs).where(eq(printJobs.tenantId, tenantId));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: "PREBILL", status: "PENDING" });
    const text = Buffer.from(jobs[0].payload, "base64").toString("latin1");
    expect(text).toContain("CONFERENCIA");
    expect(text).toContain("MESA 12");
    expect(text).toContain("R$ 60,00");
  });

  it("mesas juntas saem no cabeçalho e conta inexistente ou de outra loja é recusada", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder("12");
    const extra = await saveTable(tenantId, { label: "13", seats: 4, area: null });
    if (!extra.ok) throw new Error(extra.error);
    await mergeTables(tenantId, s.sessionId, [extra.id]);
    await agent(true);
    await enqueuePreBill(tenantId, s.sessionId);
    const [job] = await db.select().from(printJobs);
    expect(Buffer.from(job.payload, "base64").toString("latin1")).toContain("MESA 12 + 13");

    const other = await seedTenant(db);
    expect(await enqueuePreBill(other, s.sessionId)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await enqueuePreBill(tenantId, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("conta já fechada não imprime conferência", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder();
    await agent(true);
    const { tableSessions } = await import("@/infra/db/schema");
    await db.update(tableSessions).set({ status: "CLOSED", closedAt: new Date() }).where(eq(tableSessions.id, s.sessionId));
    expect(await enqueuePreBill(tenantId, s.sessionId)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
});

import { diningTables } from "@/infra/db/schema";
import { requestBillOnce } from "@/infra/tables/tables";

import { autoPrintPreBillIfEnabled } from "./prebill";

describe("pedir a conta e impressão automática", () => {
  it("o pedido de conta só é 'novo' na primeira vez (cliques repetidos não imprimem de novo)", async () => {
    const s = await sessionWithOrder();
    expect(await requestBillOnce(tenantId, s.tableId)).toMatchObject({ ok: true, firstTime: true, sessionId: s.sessionId });
    expect(await requestBillOnce(tenantId, s.tableId)).toMatchObject({ ok: true, firstTime: false });
    const { db } = await getTestDb();
    const [t] = await db.select().from(diningTables).where(eq(diningTables.id, s.tableId));
    expect(t.billRequestedAt).not.toBeNull();
  });

  it("mesa sem conta aberta não pede conta", async () => {
    const t = await saveTable(tenantId, { label: "99", seats: 2, area: null });
    if (!t.ok) throw new Error(t.error);
    expect(await requestBillOnce(tenantId, t.id)).toEqual({ ok: false });
  });

  it("em grupo de mesas juntas, pedir de outra mesa do grupo depois não conta como primeira vez", async () => {
    const s = await sessionWithOrder("12");
    const extra = await saveTable(tenantId, { label: "13", seats: 4, area: null });
    if (!extra.ok) throw new Error(extra.error);
    await mergeTables(tenantId, s.sessionId, [extra.id]);
    expect(await requestBillOnce(tenantId, s.tableId)).toMatchObject({ firstTime: true });
    expect(await requestBillOnce(tenantId, extra.id)).toMatchObject({ ok: true, firstTime: false, sessionId: s.sessionId });
  });

  it("desligada (padrão) nunca imprime sozinha; ligada imprime uma conferência", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder();
    await agent(true);
    await autoPrintPreBillIfEnabled(tenantId, s.sessionId);
    expect(await db.select().from(printJobs)).toHaveLength(0);

    await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true, autoPrintPreBill: true });
    await autoPrintPreBillIfEnabled(tenantId, s.sessionId);
    expect(await db.select().from(printJobs)).toHaveLength(1);
  });

  it("ligada, mas sem agente online: não enfileira e não dá erro", async () => {
    const { db } = await getTestDb();
    const s = await sessionWithOrder();
    await saveDineInSettings(tenantId, { ...DEFAULT_DINE_IN_SETTINGS, enabled: true, autoPrintPreBill: true });
    await expect(autoPrintPreBillIfEnabled(tenantId, s.sessionId)).resolves.toBeUndefined();
    expect(await db.select().from(printJobs)).toHaveLength(0);
  });
});
