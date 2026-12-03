/** Campanha de resgate com SQL real (PGlite): duas execuções disparadas juntas falam com o cliente uma vez só. */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { customers, marketingSends, marketingSettings, orders, storeSettings, tenants, whatsappMessages, whatsappSessions } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { runWithTenantScope } from "@/infra/whatsapp/tenant-scope";

import { runWinbackCampaign } from "./campaigns";

const PHONE = "5543999990000";
const day = { enabled: true, open: "00:00", close: "23:59" };
const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };

describe("reserva da campanha", () => {
  it("execuções sobrepostas enviam uma mensagem e criam um registro", async () => {
    vi.stubEnv("WHATSAPP_SESSION_SECRET", "test-secret-with-enough-length-32");
    await resetTestDb();
    const { db } = await getTestDb();
    const now = new Date("2026-12-03T18:00:00Z"); // 15h em Brasília
    const tenantId = await seedTenant(db);
    await db.update(tenants).set({ openingHours: hours }).where(eq(tenants.id, tenantId));
    await db.insert(storeSettings).values({ tenantId, openingHours: hours } as never);
    await db.insert(marketingSettings).values({ tenantId, enabled: true, sendFromHour: 0, sendUntilHour: 24 });
    const [customer] = await db.insert(customers).values({ tenantId, name: "Ana", phone: "43999990000" }).returning({ id: customers.id });
    const old = new Date(now.getTime() - 20 * 86_400_000);
    await db.insert(orders).values({ tenantId, customerId: customer.id, orderNumber: 1, deliveryType: "PICKUP", paymentMethod: "CASH", status: "DELIVERED", subtotalCents: 3000, totalCents: 3000, createdAt: old });
    await db.insert(whatsappSessions).values({ tenantId, phone: PHONE, lastInteractionAt: now });
    await db.insert(whatsappMessages).values({ tenantId, phone: PHONE, role: "user", content: "oi", createdAt: new Date(now.getTime() - 3_600_000) });

    const cta = vi.fn().mockResolvedValue({});
    const run = () => runWithTenantScope({ tenantId, baseUrl: "https://loja.test" }, () => runWinbackCampaign(now, { cta, template: vi.fn() }));
    const results = await Promise.all([run(), run()]);

    expect(results.map((r) => r.sent).reduce((a, b) => a + b, 0)).toBe(1);
    expect(cta).toHaveBeenCalledTimes(1);
    const sends = await db.select().from(marketingSends);
    expect(sends).toHaveLength(1);
    expect([sends[0].status, sends[0].sendDay]).toEqual(["SENT", "2026-12-03"]);
  });
});
