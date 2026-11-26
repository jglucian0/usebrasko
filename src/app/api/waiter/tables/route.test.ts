import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => ({ withinWindow: vi.fn() }));
const cache = vi.hoisted(() => ({ dineInEnabled: vi.fn() }));
const session = vi.hoisted(() => ({ get: vi.fn() }));
const board = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock("@/lib/cron/guard", () => ({ isJobWithinOperatingWindow: guard.withinWindow }));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => ({ id: "t1" }) }));
vi.mock("@/lib/cache/store-cache", () => ({ getCachedDineInEnabled: cache.dineInEnabled }));
vi.mock("@/infra/auth/waiter-session", () => ({ getWaiterSession: session.get }));
vi.mock("@/infra/tables/waiter-board", () => ({ loadWaiterBoard: board.load }));

import { NextRequest } from "next/server";

import { GET } from "./route";

const request = (query = "") => new NextRequest(`https://app.test/api/waiter/tables${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  guard.withinWindow.mockResolvedValue(true);
  cache.dineInEnabled.mockResolvedValue(true);
  session.get.mockResolvedValue({ waiterId: "w1", tenantId: "t1", name: "Carlos", tokenVersion: 0 });
  board.load.mockResolvedValue({ tables: [], ready: [], enabled: true, signature: "abcdef0123456789" });
});

describe("GET /api/waiter/tables (trava scale-to-zero)", () => {
  it("loja fechada: responde vazio sem tocar em sessão nem no banco", async () => {
    guard.withinWindow.mockResolvedValue(false);
    const res = await GET(request());
    expect((await res.json()).tables).toEqual([]);
    expect(cache.dineInEnabled).not.toHaveBeenCalled();
    expect(session.get).not.toHaveBeenCalled();
    expect(board.load).not.toHaveBeenCalled();
  });

  it("salão desligado (lido do cache): estado vazio imediato, sem sessão e sem consulta ao banco", async () => {
    cache.dineInEnabled.mockResolvedValue(false);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ enabled: false, tables: [], ready: [] });
    expect(session.get).not.toHaveBeenCalled();
    expect(board.load).not.toHaveBeenCalled();
  });

  it("salão ligado e loja aberta: segue para a sessão e o quadro", async () => {
    const res = await GET(request("?sig=abcdef0123456789"));
    expect(res.status).toBe(200);
    expect(board.load).toHaveBeenCalledWith("t1", "w1", "abcdef0123456789");
  });

  it("cache indisponível (null): não bloqueia o garçom, segue para o quadro", async () => {
    cache.dineInEnabled.mockResolvedValue(null);
    await GET(request());
    expect(board.load).toHaveBeenCalled();
  });

  it("sem sessão de garçom: 401", async () => {
    session.get.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    expect(board.load).not.toHaveBeenCalled();
  });
});
