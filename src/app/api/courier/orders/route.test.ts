import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ get: vi.fn() }));
const board = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => null })); // sem tenant: vale a janela fixa (17h–02:59)
vi.mock("@/lib/cache/store-cache", () => ({ getCachedOperatingSchedule: async () => null }));
vi.mock("@/infra/auth/courier-session", () => ({ getCourierSession: session.get }));
vi.mock("@/infra/db/courier-orders", () => ({ loadCourierBoard: board.load }));

import { NextRequest } from "next/server";

import { GET } from "./route";

const request = (query = "") => new NextRequest(`https://app.test/api/courier/orders${query}`);
const at = (hour: number) => vi.setSystemTime(new Date(Date.UTC(2026, 10, 21, hour + 3, 30)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  session.get.mockResolvedValue({ courierId: "c1", tenantId: "t1", name: "João", tokenVersion: 0 });
  board.load.mockResolvedValue({ orders: [], deliveredToday: 0, signature: "abcdef0123456789" });
});
afterEach(() => vi.useRealTimers());

describe("GET /api/courier/orders", () => {
  it("fora do expediente responde vazio sem consultar sessão nem banco", async () => {
    at(8);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect((await res.json()).orders).toEqual([]);
    expect(session.get).not.toHaveBeenCalled();
    expect(board.load).not.toHaveBeenCalled();
  });

  it("sem sessão de entregador: 401", async () => {
    at(19);
    session.get.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(board.load).not.toHaveBeenCalled();
  });

  it("com a assinatura atual devolve só { unchanged }", async () => {
    at(19);
    board.load.mockResolvedValue(null);
    const res = await GET(request("?sig=abcdef0123456789"));
    expect(await res.json()).toEqual({ unchanged: true });
    expect(board.load).toHaveBeenCalledWith("t1", "c1", "abcdef0123456789");
  });

  it("assinatura malformada é ignorada (nunca vai para a consulta)", async () => {
    at(19);
    await GET(request("?sig=' OR 1=1 --"));
    expect(board.load).toHaveBeenCalledWith("t1", "c1", null);
  });
});
