/** Entrega das mensagens com SQL real (PGlite): confirmações fora de ordem, falha tardia, isolamento e pedidos depois. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { coupons, customers, marketingSends, orders, whatsappDeliveries } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { applyStatusUpdate, loadDeliveryReport, recordCampaignRun, trackSend } from "./delivery";
import { loadMarketingStatus } from "./readiness";

const PHONE = "5543999990000";
const update = (wamid: string, status: "SENT" | "DELIVERED" | "READ" | "FAILED", errorCode: number | null = null) => ({
  phoneNumberId: undefined,
  wamid,
  status,
  at: new Date(),
  errorCode,
  errorText: errorCode ? "undeliverable" : "",
});

let tenantId = "";
let other = "";
let customerId = "";
let couponId = "";
let sendId = "";

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  other = await seedTenant(db);
  const [customer] = await db.insert(customers).values({ tenantId, name: "Ana", phone: "43999990000" }).returning({ id: customers.id });
  customerId = customer.id;
  const [coupon] = await db.insert(coupons).values({ tenantId, code: "BORA1", type: "PERCENT", value: 10, isActive: true, customerId }).returning({ id: coupons.id });
  couponId = coupon.id;
  const [send] = await db
    .insert(marketingSends)
    .values({ tenantId, customerId, phone: PHONE, segment: "AT_RISK", status: "SENT", couponId, sentAt: new Date() })
    .returning({ id: marketingSends.id });
  sendId = send.id;
});

const track = (wamid: string, minutesAgo = 10) =>
  trackSend({ tenantId, kind: "CAMPAIGN", phone: PHONE, response: { messages: [{ id: wamid }] }, template: "t", sourceId: sendId, now: new Date(Date.now() - minutesAgo * 60_000) });

describe("entrega das mensagens", () => {
  it("o status só avança e a falha não desfaz uma entrega", async () => {
    const { db } = await getTestDb();
    await track("wamid.A");
    await track("wamid.A");
    await applyStatusUpdate(tenantId, update("wamid.A", "READ"));
    await applyStatusUpdate(tenantId, update("wamid.A", "DELIVERED"));
    await applyStatusUpdate(tenantId, update("wamid.A", "FAILED", 131026));
    const rows = await db.select().from(whatsappDeliveries);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("READ");
    expect(rows[0].deliveredAt).not.toBeNull();
    const [send] = await db.select().from(marketingSends);
    expect(send.status).toBe("SENT");
  });

  it("falha devolvida depois do aceite vira falha da campanha e desativa o cupom", async () => {
    const { db } = await getTestDb();
    await track("wamid.B");
    await applyStatusUpdate(tenantId, update("wamid.B", "FAILED", 131026));
    const [send] = await db.select().from(marketingSends);
    expect(send.status).toBe("FAILED");
    expect(send.outcome).toContain("#131026");
    const [coupon] = await db.select().from(coupons).where(eq(coupons.id, couponId));
    expect(coupon.isActive).toBe(false);
  });

  it("confirmação de outra loja não toca no registro", async () => {
    const { db } = await getTestDb();
    await track("wamid.C");
    await applyStatusUpdate(other, update("wamid.C", "READ"));
    const [row] = await db.select().from(whatsappDeliveries);
    expect([row.status, row.statusAt]).toEqual(["SENT", null]);
    expect((await loadDeliveryReport(other))?.totals.accepted).toBe(0);
  });

  it("conta o pedido feito depois da mensagem e guarda a última passagem", async () => {
    const { db } = await getTestDb();
    await track("wamid.D", 60);
    await applyStatusUpdate(tenantId, update("wamid.D", "DELIVERED"));
    await db.insert(orders).values({ tenantId, customerId, orderNumber: 1, deliveryType: "PICKUP", paymentMethod: "CASH", status: "DELIVERED", subtotalCents: 4000, totalCents: 4000 });
    await recordCampaignRun(tenantId, { candidates: 1, sent: 1, skipped: 0, failed: 0 }, new Date());
    await recordCampaignRun(tenantId, { reason: "STORE_CLOSED", candidates: 0, sent: 0, skipped: 0, failed: 0 }, new Date());
    const status = await loadMarketingStatus(tenantId);
    expect([status?.report.orders, status?.report.revenueCents, status?.report.totals.delivered]).toEqual([1, 4000, 1]);
    const run = status?.readiness.items.find((i) => i.id === "run");
    expect(run?.detail).toContain("loja fechada");
    expect(run?.detail).toContain("Último envio");
  });
});
