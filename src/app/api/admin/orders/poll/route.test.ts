import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

let session: { tenantId: string; role: string } | null = { tenantId: "t1", role: "KITCHEN" };
let allowed = true;
let orders: { id: string; status: string }[] = [];

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => session }));
vi.mock("@/infra/db/admin-orders", () => ({ loadAdminOrders: vi.fn(async () => orders) }));
vi.mock("@/infra/payments/expire-orders", () => ({ expireAbandonedOrders: vi.fn(async () => 0) }));
vi.mock("@/infra/security/rate-limit", () => ({
  checkRateLimit: vi.fn(async () => ({ allowed, remaining: 0, retryAfterSeconds: 1 })),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => unknown) => void fn() }));

import { loadAdminOrders } from "@/infra/db/admin-orders";
import { expireAbandonedOrders } from "@/infra/payments/expire-orders";

import { GET } from "./route";

beforeEach(() => {
  fake.reset();
  fake.handler = (q: Query) => (q.table === "whatsapp_sessions" ? [{ total: 2 }] : []);
  session = { tenantId: "t1", role: "KITCHEN" };
  allowed = true;
  orders = [
    { id: "a", status: "RECEIVED" },
    { id: "b", status: "PREPARING" },
    { id: "c", status: "RECEIVED" },
  ];
  vi.mocked(expireAbandonedOrders).mockClear();
  vi.mocked(loadAdminOrders).mockClear();
});

describe("GET /api/admin/orders/poll", () => {
  it("401 sem sessão e 403 para papel não operacional", async () => {
    session = null;
    expect((await GET()).status).toBe(401);
    session = { tenantId: "t1", role: "CUSTOMER" };
    expect((await GET()).status).toBe(403);
    expect(loadAdminOrders).not.toHaveBeenCalled();
  });

  it("uma chamada devolve pedidos, novos (RECEIVED) e atendimentos humanos, sem cache", async () => {
    const res = await GET();
    const body = await res.json();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body.orders).toHaveLength(3);
    expect(body.newOrders).toBe(2);
    expect(body.humanHandoffs).toBe(2);
    expect(typeof body.serverTime).toBe("string");
  });

  it("não repete a limpeza de abandonados dentro do carregamento (a varredura é a throttled)", async () => {
    await GET();
    expect(loadAdminOrders).toHaveBeenCalledWith("t1", { sweep: false });
    expect(expireAbandonedOrders).toHaveBeenCalledWith({ tenantId: "t1" });
  });

  it("varredura limitada pelo throttle", async () => {
    allowed = false;
    await GET();
    expect(expireAbandonedOrders).not.toHaveBeenCalled();
  });
});
