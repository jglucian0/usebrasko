import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saipos = vi.hoisted(() => ({ retry: vi.fn(async () => ({ checked: 0, synced: 0 })) }));
const followups = vi.hoisted(() => ({
  retryStalledInbox: vi.fn(async () => 0),
  dispatchDueFollowups: vi.fn(async () => ({ storeOpen: true, due: 0, sent: 0, cancelled: 0, skipped: 0, failed: 0 })),
  runWinbackCampaign: vi.fn(async () => ({ ran: false })),
  runPaymentRecovery: vi.fn(async () => ({ sent: 0, skipped: 0 })),
  runRatingRequests: vi.fn(async () => ({ sent: 0, skipped: 0 })),
}));

vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => null })); // sem tenant: vale a janela fixa
vi.mock("@/lib/cache/store-cache", () => ({ getCachedOperatingSchedule: async () => null }));
vi.mock("@/lib/saipos", () => ({ retryPendingSaiposOrders: saipos.retry }));
vi.mock("@/infra/whatsapp/inbox", () => ({ retryStalledInbox: followups.retryStalledInbox }));
vi.mock("@/infra/whatsapp/followups", () => ({ dispatchDueFollowups: followups.dispatchDueFollowups }));
vi.mock("@/infra/marketing/campaigns", () => ({ runWinbackCampaign: followups.runWinbackCampaign }));
vi.mock("@/infra/marketing/payment-recovery", () => ({ runPaymentRecovery: followups.runPaymentRecovery }));
vi.mock("@/infra/whatsapp/ratings", () => ({ runRatingRequests: followups.runRatingRequests }));
vi.mock("@/infra/whatsapp/stores", () => ({
  listWhatsAppStoreIds: async () => ["loja-1"],
  forEachWhatsAppStore: async (_label: string, ids: string[], job: (id: string) => Promise<unknown>) => Promise.all(ids.map(job)),
}));
vi.mock("@/infra/whatsapp/reservation-notify", () => ({ runReservationReminders: async () => ({ sent: 0, skipped: 0 }) }));

vi.mock("@/infra/super-admin/monitor", () => ({ watchFromFollowups: async () => {}, watchFromSaiposRetry: async () => {} }));

import { NextRequest } from "next/server";

import { GET as followupsGET } from "./whatsapp-followups/route";
import { GET as saiposGET } from "./saipos-retry/route";

const request = () =>
  new NextRequest("https://app.test/api/cron/x", { headers: { authorization: "Bearer segredo" } });
/** Horário de Brasília (UTC-3). */
const at = (hour: number) => vi.setSystemTime(new Date(Date.UTC(2026, 10, 21, hour + 3, 30)));

beforeEach(() => {
  vi.useFakeTimers();
  process.env.CRON_SECRET = "segredo";
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe("saipos-retry: janela 17:00–01:59 BRT", () => {
  it("fora do horário responde 200 { skipped } e não toca no banco", async () => {
    at(4);
    const res = await saiposGET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ skipped: true, reason: "outside_hours" });
    expect(saipos.retry).not.toHaveBeenCalled();
  });

  it("dentro do horário (inclui madrugada até 01:59) executa", async () => {
    at(18);
    expect((await saiposGET(request())).status).toBe(200);
    at(1);
    await saiposGET(request());
    expect(saipos.retry).toHaveBeenCalledTimes(2);
  });

  it("sem autorização continua 401, mesmo fora do horário", async () => {
    at(4);
    const res = await saiposGET(new NextRequest("https://app.test/api/cron/x"));
    expect(res.status).toBe(401);
  });
});

describe("whatsapp-followups: janela 10:00–21:59 BRT", () => {
  it("fora do horário responde 200 { skipped } e não executa nenhuma rotina", async () => {
    at(23);
    const res = await followupsGET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ skipped: true, reason: "outside_hours" });
    for (const fn of Object.values(followups)) expect(fn).not.toHaveBeenCalled();
  });

  it("dentro do horário executa as rotinas", async () => {
    at(11);
    await followupsGET(request());
    expect(followups.dispatchDueFollowups).toHaveBeenCalledTimes(1);
    expect(followups.runRatingRequests).toHaveBeenCalledTimes(1);
  });
});
