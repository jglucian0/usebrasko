/**
 * Duas lojas com SQL real (PGlite): as variáveis do ambiente valem só para a loja padrão; cada loja usa o que cadastrou;
 * o webhook do Saipos de uma loja não toca em pedido de outra.
 */
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { integrationsStatements } from "@/infra/db/integrations-sql";
import { tenantIntegrations, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { authorizeSaiposWebhook, listSaiposStoreIds, loadIntegrations, loadIntegrationsView, removeSaipos, saveMarketingIntegrations, saveSaipos } from "./store";

let flagship = "";
let other = "";

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  flagship = await seedTenant(db);
  other = await seedTenant(db);
  await db.update(tenants).set({ slug: "passaporteburguer" }).where(eq(tenants.id, flagship));
  vi.unstubAllEnvs();
  vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
  vi.stubEnv("SAIPOS_PARTNER_ID", "env-partner");
  vi.stubEnv("SAIPOS_SECRET", "env-secret");
  vi.stubEnv("SAIPOS_STORE_ID", "env-store");
  vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "111111111111");
  vi.stubEnv("META_CAPI_TOKEN", "env-capi-token");
  vi.stubEnv("NEXT_PUBLIC_GA_ID", "G-ENVENV1");
});

describe("integrações por loja", () => {
  it("as contas do ambiente são SÓ da loja padrão", async () => {
    const mine = await loadIntegrations(flagship);
    expect([mine.saipos?.storeId, mine.metaPixelId, mine.metaCapiToken, mine.gaMeasurementId]).toEqual(["env-store", "111111111111", "env-capi-token", "G-ENVENV1"]);

    expect(await loadIntegrations(other)).toEqual({ saipos: null, metaPixelId: null, metaCapiToken: null, gaMeasurementId: null });
    expect(await listSaiposStoreIds()).toEqual([flagship]);
  });

  it("a loja usa o próprio cadastro, cifrado, e a tela nunca recebe segredo nem valor do ambiente", async () => {
    const { db } = await getTestDb();
    await saveSaipos(other, { partnerId: "p2", secret: "segredo-da-outra", storeId: "222" });
    await saveMarketingIntegrations(other, { metaPixelId: "222222222222", metaCapiToken: "token-capi-da-outra-loja", gaMeasurementId: null });

    const [row] = await db.select().from(tenantIntegrations).where(eq(tenantIntegrations.tenantId, other));
    expect(JSON.stringify(row)).not.toMatch(/segredo-da-outra|token-capi-da-outra/);

    const found = await loadIntegrations(other);
    expect(found.saipos).toMatchObject({ secret: "segredo-da-outra", storeId: "222", source: "STORE" });
    expect([found.metaPixelId, found.metaCapiToken, found.gaMeasurementId]).toEqual(["222222222222", "token-capi-da-outra-loja", null]);
    expect((await listSaiposStoreIds()).sort()).toEqual([flagship, other].sort());

    const view = await loadIntegrationsView(other);
    expect(JSON.stringify(view)).not.toMatch(/segredo-da-outra|token-capi|env-/);
    expect(view.marketing.hasCapiToken).toBe(true);
  });

  it("trocar o pixel sem informar token não leva o token antigo junto", async () => {
    await saveMarketingIntegrations(other, { metaPixelId: "222222222222", metaCapiToken: "token-capi-da-outra-loja", gaMeasurementId: null });
    await saveMarketingIntegrations(other, { metaPixelId: "222222222222", metaCapiToken: null, gaMeasurementId: null });
    expect((await loadIntegrations(other)).metaCapiToken).toBe("token-capi-da-outra-loja");
    await saveMarketingIntegrations(other, { metaPixelId: "333333333333", metaCapiToken: null, gaMeasurementId: null });
    expect((await loadIntegrations(other)).metaCapiToken).toBeNull();
  });

  it("webhook do Saipos: só a chave E o segredo da loja abrem, e desconectar invalida", async () => {
    const hook = await saveSaipos(other, { partnerId: "p2", secret: "s2secret", storeId: "222" });
    expect(await authorizeSaiposWebhook(hook.webhookKey, hook.webhookSecret)).toEqual({ tenantId: other, storeId: "222" });
    expect(await authorizeSaiposWebhook(hook.webhookKey, "errado")).toBeNull();
    expect(await authorizeSaiposWebhook("0".repeat(32), hook.webhookSecret)).toBeNull();
    await removeSaipos(other);
    expect(await authorizeSaiposWebhook(hook.webhookKey, hook.webhookSecret)).toBeNull();
    expect((await loadIntegrations(other)).saipos).toBeNull();
  });

  it("o evento do webhook de uma loja não muda pedido de outra", async () => {
    const { db } = await getTestDb();
    const { customers, orders } = await import("@/infra/db/schema");
    const [customer] = await db.insert(customers).values({ tenantId: flagship, name: "Ana", phone: "43999990000" }).returning({ id: customers.id });
    const [order] = await db
      .insert(orders)
      .values({ tenantId: flagship, customerId: customer.id, orderNumber: 1, deliveryType: "PICKUP", paymentMethod: "CASH", status: "RECEIVED", subtotalCents: 100, totalCents: 100 })
      .returning({ id: orders.id });
    const hook = await saveSaipos(other, { partnerId: "p2", secret: "s2secret", storeId: "222" });

    const { POST } = await import("@/app/api/webhooks/saipos/[key]/route");
    const response = await POST(
      new NextRequest(`https://x.test/api/webhooks/saipos/${hook.webhookKey}?secret=${hook.webhookSecret}`, { method: "POST", body: JSON.stringify({ event: "CANCELLED", cod_store: "222", order_id: order.id }) }),
      { params: Promise.resolve({ key: hook.webhookKey }) },
    );
    expect(await response.json()).toMatchObject({ updated: 0, reason: "order_not_found" });
    const [untouched] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id));
    expect(untouched.status).toBe("RECEIVED");
  });
});

describe("migração: corta o vínculo herdado com o Saipos da loja padrão", () => {
  it("desliga o reenvio dos pedidos das outras lojas, preserva a padrão e pode repetir", async () => {
    const pg = new PGlite();
    await pg.exec(`
      CREATE TABLE tenants (id uuid PRIMARY KEY, slug text NOT NULL);
      CREATE TABLE orders (id serial PRIMARY KEY, tenant_id uuid NOT NULL, saipos_sync_status text NOT NULL, saipos_last_error text);
      INSERT INTO tenants VALUES ('11111111-1111-4111-8111-111111111111', 'passaporteburguer'), ('22222222-2222-4222-8222-222222222222', 'outra');
      INSERT INTO orders (tenant_id, saipos_sync_status) VALUES
        ('11111111-1111-4111-8111-111111111111', 'FAILED'), ('22222222-2222-4222-8222-222222222222', 'FAILED'),
        ('22222222-2222-4222-8222-222222222222', 'PENDING'), ('22222222-2222-4222-8222-222222222222', 'SYNCED');
    `);
    for (let run = 0; run < 2; run++) for (const statement of integrationsStatements("passaporteburguer")) await pg.exec(statement);
    const { rows } = await pg.query<{ saipos_sync_status: string }>("select saipos_sync_status from orders order by id");
    expect(rows.map((r) => r.saipos_sync_status)).toEqual(["FAILED", "DISABLED", "DISABLED", "SYNCED"]);
  });
});
