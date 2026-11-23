import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const agent = vi.hoisted(() => ({
  authenticateAgent: vi.fn(),
  touchAgent: vi.fn(async () => undefined),
  enqueueDuePrintJobs: vi.fn(async () => 0),
  claimPrintJobs: vi.fn(async () => [{ id: "j1", payload: "AA==", copies: 1 }]),
}));
const settings = vi.hoisted(() => ({ load: vi.fn(async () => ({ printSettings: { mode: "FALLBACK", copies: 2 } })) }));

vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => null })); // sem tenant: vale a janela fixa (17h–01:59)
vi.mock("@/lib/cache/store-cache", () => ({ getCachedOperatingSchedule: async () => null }));
vi.mock("@/infra/printing/agent", () => agent);
vi.mock("@/infra/db/store-settings", () => ({ loadStoreSettings: settings.load }));

import { NextRequest } from "next/server";

import { GET } from "./route";

const request = () => new NextRequest("https://app.test/api/print-agent/jobs", { headers: { authorization: "Bearer pba_chave" } });
/** Horário de Brasília (UTC-3). */
const at = (hour: number) => vi.setSystemTime(new Date(Date.UTC(2026, 10, 21, hour + 3, 30)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  agent.authenticateAgent.mockResolvedValue({ tenantId: "t1" });
});
afterEach(() => vi.useRealTimers());

describe("GET /api/print-agent/jobs", () => {
  it("fora do expediente responde idle sem tocar no banco (nem a chave é consultada)", async () => {
    at(5);
    const res = await GET(request());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe("idle");
    expect(body.pollSeconds).toBeGreaterThanOrEqual(60);
    expect(agent.authenticateAgent).not.toHaveBeenCalled();
    expect(settings.load).not.toHaveBeenCalled();
  });

  it("chave inválida: 401 e nada é enfileirado", async () => {
    at(19);
    agent.authenticateAgent.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(agent.enqueueDuePrintJobs).not.toHaveBeenCalled();
    expect(agent.claimPrintJobs).not.toHaveBeenCalled();
  });

  it("chave válida no expediente: registra presença, enfileira pela regra e entrega as pendentes", async () => {
    at(19);
    const res = await GET(request());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(agent.touchAgent).toHaveBeenCalledWith("t1");
    expect(agent.enqueueDuePrintJobs).toHaveBeenCalledWith("t1", { mode: "FALLBACK", copies: 2 });
    expect(agent.claimPrintJobs).toHaveBeenCalledWith("t1", 2);
    expect(body.jobs).toEqual([{ id: "j1", payload: "AA==", copies: 1 }]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
