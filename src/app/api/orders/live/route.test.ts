import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

let withinWindow = true;
let session: { customerId: string; tenantId: string } | null = { customerId: "c1", tenantId: "t1" };

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("@/lib/cron/guard", () => ({ isJobWithinOperatingWindow: async () => withinWindow }));
vi.mock("@/infra/auth/customer-session", () => ({ getAuthSession: async () => session }));

import { GET } from "./route";

beforeEach(() => {
  fake.reset();
  session = { customerId: "c1", tenantId: "t1" };
  withinWindow = true;
  fake.handler = (q: Query) =>
    q.table === "orders" ? [{ id: "o1", status: "PREPARING", cancelReason: null }] : [];
});

describe("GET /api/orders/live", () => {
  it("fora do expediente: 403 STORE_CLOSED antes de qualquer sessão ou consulta ao banco", async () => {
    withinWindow = false;
    const res = await GET();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "STORE_CLOSED" });
    expect(fake.queries).toHaveLength(0);
  });

  it("401 sem sessão, sem tocar no banco", async () => {
    session = null;
    const res = await GET();
    expect(res.status).toBe(401);
    expect(fake.queries).toHaveLength(0);
  });

  it("devolve só id/status/cancelReason dos pedidos do cliente, sem cache", async () => {
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ orders: [{ id: "o1", status: "PREPARING", cancelReason: null }] });
    expect(fake.queries).toHaveLength(1);
  });
});
