/**
 * Ação repetida não duplica (SQL real, PGlite): índices únicos, pedido de mesa reenviado, envio ao Saipos e migração.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { customers, diningTables, milesLedger, orders, storeSettings, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { sendClaimStatements } from "@/infra/db/send-claims-sql";
import { createTableOrder } from "@/infra/tables/tables";
import { sendOrderToSaipos } from "@/lib/saipos";

const day = { enabled: true, open: "00:00", close: "23:59" };
const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };
let tenantId = "";
let tableId = "";
let productId = "";

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  await db.update(tenants).set({ slug: "passaporteburguer" }).where(eq(tenants.id, tenantId));
  await db.insert(storeSettings).values({ tenantId, openingHours: hours } as never);
  productId = await seedProduct(db, tenantId, "X-Burger", 2500);
  const [table] = await db.insert(diningTables).values({ tenantId, label: "1", qrToken: "a".repeat(36) }).returning({ id: diningTables.id });
  tableId = table.id;
});

const order = (idempotencyKey: string) =>
  createTableOrder({ tenantId, tableId, items: [{ productId, quantity: 1, addons: [] }], origin: "WAITER", mayOpenTable: true, idempotencyKey });

describe("todo índice único das migrações está no schema (o db:push não os remove)", () => {
  it("nenhum nome ficou só na migração", () => {
    const dir = join(process.cwd(), "src", "infra", "db");
    const schema = readFileSync(join(dir, "schema.ts"), "utf8");
    const missing = readdirSync(dir)
      .filter((f) => f.startsWith("migrate-") || f.endsWith("-sql.ts"))
      .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/UNIQUE INDEX (?:IF NOT EXISTS )?(\w+)/g)].map((m) => m[1]))
      .filter((name) => !schema.includes(`"${name}"`));
    expect(missing).toEqual([]);
  });

  it("o bônus de boas-vindas só entra uma vez por cliente", async () => {
    const { db } = await getTestDb();
    const [c] = await db.insert(customers).values({ tenantId, name: "Ana", phone: "43999990000" }).returning({ id: customers.id });
    const bonus = { tenantId, customerId: c.id, type: "BONUS" as const, miles: 10, description: "Bônus de boas-vindas" };
    await db.insert(milesLedger).values(bonus);
    await expect(db.insert(milesLedger).values(bonus)).rejects.toThrow();
  });
});

describe("pedido de salão reenviado", () => {
  const KEY = "6f1c1a52-0000-4000-8000-000000000001";

  it("a mesma chave devolve o mesmo pedido, inclusive em envios disparados juntos", async () => {
    const [a, b] = await Promise.all([order(KEY), order(KEY)]);
    const c = await order(KEY);
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, true]);
    expect(new Set([a, b, c].map((r) => (r.ok ? r.orderId : ""))).size).toBe(1);
    const { db } = await getTestDb();
    expect(await db.select().from(orders)).toHaveLength(1);
  });

  it("chaves diferentes são pedidos diferentes", async () => {
    await order(KEY);
    await order("6f1c1a52-0000-4000-8000-000000000002");
    const { db } = await getTestDb();
    expect(await db.select().from(orders)).toHaveLength(2);
  });
});

describe("envio ao Saipos", () => {
  it("disparos juntos chamam a API de pedido uma vez só; falha libera para reenviar", async () => {
    vi.stubEnv("SAIPOS_PARTNER_ID", "p");
    vi.stubEnv("SAIPOS_SECRET", "s");
    vi.stubEnv("SAIPOS_STORE_ID", "1");
    let fail = true;
    const posts: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).endsWith("/auth")) return Response.json({ token: "t", expires_in: 3600 });
      posts.push(String(url));
      return fail ? new Response("fora", { status: 500 }) : Response.json({ id: "sp-1" });
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const created = await order("6f1c1a52-0000-4000-8000-000000000003");
    const id = created.ok ? created.orderId : "";

    await Promise.all([sendOrderToSaipos(id), sendOrderToSaipos(id)]);
    expect(posts).toHaveLength(1);
    fail = false;
    expect(await sendOrderToSaipos(id)).toMatchObject({ ok: true });
    expect(posts).toHaveLength(2);
  });
});

describe("migração das reservas", () => {
  it("só acrescenta, pode repetir e barra a segunda campanha do dia", async () => {
    const pg = new PGlite();
    await pg.exec("CREATE TABLE orders (id serial PRIMARY KEY); CREATE TABLE marketing_sends (id serial PRIMARY KEY, tenant_id text, customer_id text); INSERT INTO marketing_sends (tenant_id, customer_id) VALUES ('t','c'), ('t','c');");
    for (let run = 0; run < 2; run++) for (const statement of sendClaimStatements) await pg.exec(statement);
    await pg.exec("INSERT INTO marketing_sends (tenant_id, customer_id, send_day) VALUES ('t','c','2026-12-03')");
    await expect(pg.exec("INSERT INTO marketing_sends (tenant_id, customer_id, send_day) VALUES ('t','c','2026-12-03')")).rejects.toThrow(/duplicate/i);
  });
});
