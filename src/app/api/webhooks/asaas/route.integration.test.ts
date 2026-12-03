/** O webhook da conta do ambiente só mexe nos pedidos da loja padrão, com SQL real (PGlite). */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { orders, payments, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedOrder, seedPayment, seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { POST } from "./route";

let flagship = "";
let other = "";

beforeEach(async () => {
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "token-do-ambiente");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await resetTestDb();
  const { db } = await getTestDb();
  flagship = await seedTenant(db);
  other = await seedTenant(db);
  await db.update(tenants).set({ slug: "passaporteburguer" }).where(eq(tenants.id, flagship));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function overdue(tenantId: string, eventId: string) {
  const { db } = await getTestDb();
  const product = await seedProduct(db, tenantId, "X", 3000);
  const order = await seedOrder(db, tenantId, { status: "AWAITING_PAYMENT", items: [{ productId: product, quantity: 1 }] });
  await seedPayment(db, order.id, 3000);
  await db.update(payments).set({ status: "PENDING", paidAt: null }).where(eq(payments.orderId, order.id));
  const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
  const response = await POST(
    new Request("http://localhost/api/webhooks/asaas", {
      method: "POST",
      headers: { "asaas-access-token": "token-do-ambiente" },
      body: JSON.stringify({ id: eventId, event: "PAYMENT_OVERDUE", payment: { id: payment.providerPaymentId, externalReference: order.id, value: 30, status: "OVERDUE" } }),
    }) as never,
  );
  const [after] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id));
  return { body: await response.json(), status: after.status };
}

describe("webhook do Asaas da conta do ambiente", () => {
  it("ignora pagamento de outra loja", async () => {
    expect(await overdue(other, "evt_outra")).toMatchObject({ body: { ignored: "unknown_payment" }, status: "AWAITING_PAYMENT" });
  });

  it("continua tratando o da loja padrão", async () => {
    expect(await overdue(flagship, "evt_padrao")).toMatchObject({ body: { ok: true }, status: "CANCELED" });
  });
});
